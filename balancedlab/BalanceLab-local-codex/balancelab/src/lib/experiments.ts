import { trialMetrics } from './education';
import { keys, validate, type Parameters } from './physics';
import { compileLaw } from './controlLaw';
import { validSample } from './storage';
import { duration, scenario, type Frame } from './studio';
import type { Telemetry } from './types';

export type Experiment = {id:string; name:string; date:string; frame:Frame};
export const experimentsKey = 'balancelab.studio.experiments.v1';
const capacity = 32;
const object = (value:unknown): value is Record<string,unknown> =>
  !!value && typeof value==='object' && !Array.isArray(value);
const finite = (value:unknown):value is number => typeof value==='number' && Number.isFinite(value);

function isFrame(value:unknown):value is Frame {
  if (!object(value) || value.scenario!==scenario || typeof value.source!=='string' ||
      typeof value.fallen!=='boolean' || !finite(value.ms) || value.ms<5 ||
      value.ms>duration || value.ms%5!==0 || !finite(value.limited) ||
      !Number.isInteger(value.limited) || value.limited<0 || value.limited>value.ms/5 ||
      !object(value.parameters) || !validate(value.parameters as Parameters) ||
      !object(value.baselinePID) || !['kp','ki','kd'].every(key=>finite((value.baselinePID as Record<string,unknown>)[key]))) return false;
  if (value.language==='cpp17') {
    if (!value.source.trim() || value.source.length>8192) return false;
  } else {
    if (value.language!==undefined && value.language!=='expression') return false;
    try { compileLaw(value.source); } catch { return false; }
  }
  const {trial,reference,ms} = value;
  if (!Array.isArray(trial) || !Array.isArray(reference) || trial.length!==reference.length ||
      trial.length<2 || trial.length>122 || !trial.every(validSample) || !reference.every(validSample)) return false;
  return trial[0].timestamp_ms===0 && trial.at(-1)?.timestamp_ms===ms &&
    trial.every((sample,i)=>sample.timestamp_ms===reference[i].timestamp_ms &&
      (!i || sample.timestamp_ms>trial[i-1].timestamp_ms && sample.timestamp_ms-trial[i-1].timestamp_ms<=50));
}
function isExperiment(value:unknown):value is Experiment {
  return object(value) && typeof value.id==='string' && !!value.id &&
    typeof value.name==='string' && !!value.name.trim() && value.name.length<=80 &&
    typeof value.date==='string' && Number.isFinite(Date.parse(value.date)) && isFrame(value.frame);
}

export function readExperiments() {
  let raw:string|null = null;
  try {
    raw = localStorage.getItem(experimentsKey);
    const entries:unknown = raw===null ? [] : JSON.parse(raw);
    if (Array.isArray(entries) && entries.length<=capacity && entries.every(isExperiment) &&
        new Set(entries.map(entry=>entry.id)).size===entries.length) {
      return {entries,raw,issue:''};
    }
  } catch { /* Provide recovery without overwriting stored data. */ }
  return {entries:[] as Experiment[],raw,issue:'The saved experiment library could not be read.'};
}

export function saveExperiment(name:string,frame:Frame) {
  const {entries,issue} = readExperiments();
  if (issue) throw Error(issue);
  if (entries.length>=capacity) throw Error('The library holds 32 experiments. Export this run to keep a copy.');
  const entry = {id:crypto.randomUUID(),name:name.trim(),date:new Date().toISOString(),frame};
  if (!isExperiment(entry)) throw Error('Provide a name and a run with at least two matching samples.');
  const next = [entry,...entries];
  localStorage.setItem(experimentsKey,JSON.stringify(next));
  return next;
}

export function outcome(frame:Frame) {
  if (frame.fallen) return 'Fall limit reached';
  return frame.ms===duration ? 'Complete' : 'Stopped early';
}

export function sameConditions(first:Frame,second:Frame) {
  return first.scenario===second.scenario && keys.every(k=>first.parameters[k]===second.parameters[k]) &&
    first.baselinePID.kp===second.baselinePID.kp && first.baselinePID.ki===second.baselinePID.ki &&
    first.baselinePID.kd===second.baselinePID.kd;
}

export function measure(samples:Telemetry[]) {
  const metrics = trialMetrics(samples);
  const afterPush = samples.filter(sample=>sample.timestamp_ms>2000);
  const recovery = trialMetrics(afterPush)?.recovery;
  const rmsDuty = samples.length>1 && samples.every(sample=>finite(sample.motor_left_pct))
    ? Math.sqrt(samples.reduce((sum,sample)=>sum+sample.motor_left_pct!**2,0)/samples.length)
    : null;
  return {
    rms:metrics?.rms ?? null, crossings:metrics?.crossings ?? null, rmsDuty,
    recovery:recovery==null ? null : recovery+(afterPush[0].timestamp_ms-2000)/1000,
  };
}

export function display(value:number|null,unit:string,places=2) {
  return value===null?'Unavailable':value.toFixed(places)+unit;
}

export function report(entries:Experiment[]) {
  const comparable = entries.every(({frame})=>sameConditions(entries[0].frame,frame) && outcome(frame)==='Complete');
  const lines = ['BalanceLab experiment report','Source · Studio simulation','',
    comparable ? 'Comparison uses complete runs with matching conditions.' : 'Inspect each result in its own conditions and elapsed interval.',
    'Recovery uses at least two final seconds within ±2° and ±3°/s following the scheduled push.'];
  for (const {name,date,frame} of entries) {
    const candidate = measure(frame.trial);
    const baseline = measure(frame.reference);
    lines.push('',name,date,outcome(frame)+' · '+frame.ms/1000+' s',frame.scenario,
      'Initial lean 8° · Push at 2 s (+8°, +3°/s) · Step 5 ms',
      frame.language==='cpp17'?'C++17 controller':'Controller expression',frame.source,
      'Model parameters',JSON.stringify(frame.parameters),
      'Baseline gains',JSON.stringify(frame.baselinePID),
      ...[candidate,baseline].map((m,i)=>(i?'Baseline PID':'Controller')+' · RMS tilt '+display(m.rms,'°')+
        ' · RMS duty '+display(m.rmsDuty,'%')+' · Crossings '+(m.crossings??'Unavailable')+
        ' · Recovery '+display(m.recovery,' s')),
      'Controller saturation · '+frame.limited+' steps');
  }
  return lines.join('\n');
}

export function experimentCSV({frame}:Experiment) {
  const fields = ['timestamp_ms','angle_deg','target_deg','angular_velocity_dps','motor_left_pct','position_m','speed_mps','state'] as const;
  const rows = frame.trial.flatMap((sample,i)=>[
    ['controller',...fields.map(key=>sample[key]??'')].join(','),
    ['baseline',...fields.map(key=>frame.reference[i][key]??'')].join(','),
  ]);
  return ['series,'+fields.join(','),...rows].join('\n');
}
