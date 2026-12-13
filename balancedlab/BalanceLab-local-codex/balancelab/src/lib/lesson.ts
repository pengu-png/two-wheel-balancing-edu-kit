import { trialMetrics } from './education';
import { Pendulum } from './physics';
import type { Telemetry } from './types';

export const lessonKey = 'balancelab.lesson.pendulum-v1.proportional.v1';
export const predictions = ['It falls further', 'It stays at 8°', 'It moves upright'];
export const gains = [20,32,48] as const;
export type Gain = typeof gains[number];
export type Progress = { prediction?: string; gain?: Gain; complete?: boolean };

// Run a short offline experiment in model time. No connection to the workspace provider.
export function experiment(kp: Gain | 0) {
  const plant = new Pendulum();
  const samples:Telemetry[] = [];
  for (let i=0;i<=800;i++) {
    if (i) plant.step({kp,ki:0,kd:0});
    if (i%4 === 0 || plant.fallen) samples.push({
      ...plant.sample(), type:'telemetry',timestamp_ms:i*5,target_deg:0,
      state:plant.fallen ? 'FALLEN' : 'BALANCING',
    });
    if (plant.fallen) break;
  }
  const metrics = trialMetrics(samples);
  if (!metrics) throw Error('Invalid lesson trace');
  return {kp,samples,metrics,fallen:plant.fallen};
}
export type Trace = ReturnType<typeof experiment>;

export function readLesson(): {progress:Progress; warning:string} {
  try {
    const raw = localStorage.getItem(lessonKey);
    if (raw === null) return {progress:{},warning:''};
    const data = JSON.parse(raw);
    if (data && predictions.includes(data.prediction) &&
        (data.gain === undefined || gains.includes(data.gain)) &&
        (data.complete === undefined || (data.complete === true && data.gain !== undefined))) {
      return {progress:{prediction:data.prediction,gain:data.gain,complete:data.complete},warning:''};
    }
  } catch { /* Preserve unreadable or unavailable storage. */ }
  return {progress:{},warning:'Saved lesson unavailable. Progress will stay in this tab.'};
}
