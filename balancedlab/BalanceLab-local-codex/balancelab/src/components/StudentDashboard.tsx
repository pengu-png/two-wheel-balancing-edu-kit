import { useState, type ReactNode } from 'react';
import { ArrowRight, BookOpen, Circle, Hand, HelpCircle, Square, BatteryMedium } from 'lucide-react';
import { sourceNames, type Source } from '../lib/types';
import type { GainRanges, LearningMode, PID, PidSession, Telemetry } from '../lib/types';
import { studentStatus, wobble } from '../lib/education';
import { StudentControls } from './StudentControls';
import { GraphExplorer } from './GraphExplorer';
import { LearningCards } from './LearningCards';
import { MiniChallenges } from './MiniChallenges';
import { StudentResults } from './StudentResults';
import { Walkthrough } from './Walkthrough';
export type StudentModel = {
  learningMode:LearningMode; page:string; mode:Source; data:Telemetry|null; valid:boolean; history:Telemetry[];
  draft:PID; applied:PID|null; ranges:GainRanges; setDraft:(value:PID)=>void; apply:()=>Promise<unknown>;
  push:()=>Promise<unknown>; onEmergency?:()=>Promise<unknown>; lockedTrial:boolean; recording:boolean; elapsed:number; busy:boolean; onRecord:()=>void;
  twin:ReactNode; controlPanel:ReactNode; sessions:PidSession[]; lastTrial?:PidSession|null;
  challenge:number; setChallenge:(index:number)=>void; onChallenge:(index:number,prediction:string)=>Promise<void>;
  navigate:(page:string)=>void;
};
export function StudentDashboard({ model:m }: { model:StudentModel }) {
  const [tour,setTour]=useState(false); const [intro,setIntro]=useState(()=>{try{return localStorage.getItem('balancelab.tour.dismissed')!=='yes';}catch{return true;}});
  const status=studentStatus(m.data,m.valid); const wobbleLevel=m.valid?wobble(m.history):{label:'Unavailable',value:null};
  const learn = m.learningMode === 'Learn';
  const simulated = m.mode === 'SIMULATION';
  const controls = <StudentControls draft={m.draft} applied={m.applied} ranges={m.ranges} setDraft={m.setDraft}
    apply={m.apply} disabled={!simulated || !m.valid || m.recording || m.busy} learn={learn}/>;
  function closeTour() {
    setTour(false); setIntro(false);
    try { localStorage.setItem('balancelab.tour.dismissed','yes'); } catch { /* Optional preference. */ }
  }
  function tryChallenge(index: number) { m.setChallenge(index); m.navigate('Experiment Lab'); }
  return <div className="student-experience">
    {m.page === 'Overview' && <>
      {!learn && <div className="overview-heading"><div><p className="product-label">Two-wheel control trainer</p><h1>Robot overview</h1>
        <p>Follow the tilt, inspect the response and experiment with balance.</p></div>
        <div className="welcome-actions"><button className="button secondary" onClick={()=>setTour(true)}><HelpCircle size={16}/>{intro?'Take a quick tour':'Replay tutorial'}</button></div>
      </div>}
      {learn && <LearningCards onTry={tryChallenge}/>}
      <div className="play-workbench">
        <div className="stack"><section id="robot-playground" className="playground-wrapper">
          {m.twin}
          <div className="simple-telemetry">
            <div><span>Tilt angle</span><strong>{m.data ? m.data.angle_deg.toFixed(1)+'°' : 'Unknown'}</strong><small>Relative to upright</small></div>
            <div><span>Pack voltage</span><strong>{m.data?.battery_voltage?.toFixed(2) ?? 'Unknown'}{m.data?.battery_voltage !== undefined && ' V'}</strong><small><BatteryMedium size={13}/> {sourceNames[m.mode]}</small></div>
            <div><span>Lean variation</span><strong>{wobbleLevel.value == null ? 'Unavailable' : wobbleLevel.value.toFixed(2)+'°'}</strong><small>3-second deviation</small></div>
          </div>
          {m.data?.position_m !== undefined && <div className="simple-telemetry physics-motion">
            <div><span>Axle position</span><strong>{m.data.position_m.toFixed(2)} m</strong><small>Model estimate</small></div>
            <div><span>Wheel speed</span><strong>{m.data.speed_mps?.toFixed(2)} m/s</strong><small>Along the floor</small></div>
            <div><span>Drive torque</span><strong>{m.data.torque_nm?.toFixed(3)} N·m</strong><small>Both wheels</small></div>
          </div>}
          {simulated && <><div className={`robot-friendly-feedback ${status.tone}`}><span className="feedback-indicator"/>{status.message}</div>
          <div className="playground-actions"><button className="button push-button" disabled={!m.valid || m.data?.state !== 'BALANCING' || m.busy || m.lockedTrial} onClick={()=>void m.push()}>
            <Hand size={18}/>Give the robot a push</button><button className="button secondary" disabled={!m.recording && !m.valid} onClick={m.onRecord}>
              {m.recording ? <Square size={15}/> : <Circle size={15}/>} {m.recording ? 'Stop recording' : 'Record a try'}</button></div></>}
        </section><GraphExplorer history={m.history} mode={m.mode} valid={m.valid} openInitially={learn}/></div>
        <div className="stack tuning-bench">{simulated && controls}{m.controlPanel}
          <section className="panel lesson-link" id="mini-challenge-link"><BookOpen size={20}/><div><h2>Disturbance challenge</h2><p>Predict how the simulated robot responds to a push.</p><button className="text-button" onClick={()=>tryChallenge(0)}>Explore challenges<ArrowRight size={15}/></button></div></section></div>
      </div>
    </>}
    {m.page === 'Experiment Lab' && <MiniChallenges index={m.challenge} setIndex={m.setChallenge} onStart={m.onChallenge} recording={m.recording} elapsed={m.elapsed} disabled={!m.valid||m.busy||!m.applied} mode={m.mode} twin={m.twin} controls={simulated ? controls : m.controlPanel} history={m.history} valid={m.valid} lastTrial={m.lastTrial} onCompare={()=>m.navigate('Results & Comparison')} onSettings={()=>m.navigate('Settings')}/>}
    {m.page === 'Results & Comparison' && <StudentResults sessions={m.sessions} onNew={()=>m.navigate('Experiment Lab')}/>}
    {tour && <Walkthrough onClose={closeTour} onEmergency={m.onEmergency}/>}
  </div>;
}
