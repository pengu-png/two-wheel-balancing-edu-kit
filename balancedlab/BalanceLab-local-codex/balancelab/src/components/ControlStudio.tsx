
import { Code2, Download, Play, RotateCcw, Square, Terminal } from 'lucide-react';
import { trialMetrics } from '../lib/education';
import { duration } from '../lib/studio';
import { download } from '../lib/storage';
import { examples, type useStudio } from '../lib/useStudio';
import type { Telemetry } from '../lib/types';
import { SaveExperiment, type useExperiments } from './ExperimentLibrary';
import { RobotVisualizer } from './RobotVisualizer';
import { RealtimeChart } from './RealtimeChart';
import '../studio.css';

function Score({name,samples}:{name:string;samples:Telemetry[]}) {
  const metrics = trialMetrics(samples);
  const effort = samples.length>1 ? Math.sqrt(samples.reduce((sum,s)=>sum+(s.motor_left_pct??0)**2,0)/samples.length) : null;
  return <tr><th scope="row">{name}</th>
    <td>{metrics ? metrics.rms.toFixed(2)+'°':'—'}</td>
    <td>{metrics?.crossings ?? '—'}</td>
    <td>{effort===null?'—':effort.toFixed(1)+'%'}</td>
  </tr>;
}

export function ControlStudio({studio,locked,save}:{studio:ReturnType<typeof useStudio>; locked:boolean; save:ReturnType<typeof useExperiments>['save']}) {
  const {source,tab,frame,running,message,error} = studio;

  const trial = frame?.trial ?? [];
  const data = trial.at(-1) ?? null;
  const series = [
    {id:'candidate',name:'Your controller',samples:trial},
    {id:'baseline',name:'Baseline PID',samples:frame?.reference ?? []},
  ];
  return <div className="control-studio">
    <div className="studio-scenario">
      <strong>Simulation · Estimated robot</strong>
      <span>8° initial lean</span><span>+8° and +3°/s at 2 s</span><span>6 s duration</span>
      <span>Baseline PID · 32 / 0.8 / 4.2</span>
    </div>
    <div className="law-workspace">
      <section className="panel studio-editor">
        <div className="panel-head"><h2><Code2 size={17}/>{studio.cpp?'C++17 controller':'Controller expression'}</h2>
          <button className="text-button" disabled={running} onClick={()=>studio.edit(examples[tab])}>Restore example</button></div>
        <div className="studio-body">
          <p>Expressions · P, PD, PID. Choose any other example for C++17.</p>
          <div className="studio-actions">{(Object.keys(examples) as (keyof typeof examples)[]).map(key=>
            <button className="button secondary" disabled={running} aria-pressed={key===tab} key={key} onClick={()=>studio.select(key)}>{key}</button>)}</div>
          <label htmlFor="law">Motor duty (%) · clamped to ±100%</label>
          <textarea style={studio.cpp?{minHeight:270}:undefined} id="law" spellCheck={false} autoCapitalize="off" readOnly={running} aria-describedby="law-inputs"
            value={source} onChange={e=>studio.edit(e.target.value)}/>
          {studio.cpp ? <div id="law-inputs">
            <p>Return a signed duty for both wheels every 5 ms. Each run starts with fresh state.</p>
            <details><summary>RobotState and helpers</summary>
              <p>pitch_deg, rate_deg_s, position_m, speed_m_s, time_s, dt_s are floats. Use clamp(value, low, high). Freestanding C++17 with a 4 MiB controller memory limit.</p>
            </details>
          </div> : <><p id="law-inputs">Combine numbers and inputs with + − * / and parentheses. Use a decimal point and an explicit * for multiplication.</p>
          <details><summary>Inputs and example scaling</summary>
            <p>pitch (°), rate (°/s), integral (°·s), position (m), speed (m/s), time (s).</p>
            <p>Positive pitch leans forward. The examples scale Kp by 0.12 and Ki and Kd by 0.08. The integral is bounded to ±15 °·s.</p>
          </details></>}
          <div className="studio-actions">
            <button className="button primary" disabled={running||locked} onClick={studio.run}><Play size={15}/>{studio.cpp?'Compile & Run':'Run'}</button>
            <button className="button secondary" disabled={!running} onClick={studio.stop}><Square size={14}/>Stop</button>
            <button className="button secondary" onClick={studio.reset}><RotateCcw size={15}/>Reset trial</button>
          </div>
          <div className="studio-console" data-error={error}><strong><Terminal size={15}/>Console</strong>
            <div style={{whiteSpace:'pre-wrap'}} role={error?'alert':'status'}>{locked?'Reset the workspace emergency stop to run.':message}</div>
            {frame && source!==frame.source && <div>Edited since last run. Displayed results use the previous expression.</div>}
          </div>
        </div>
      </section>
      <div className="studio-output">
        <RobotVisualizer data={data} valid={!!data} mode="SIMULATION" running={false} disturb={()=>{}} studio/>
        <div className="studio-readout"><strong>{((frame?.ms??0)/1000).toFixed(2)} / 6 s</strong>
          <progress aria-label="Trial time" value={frame?.ms??0} max={duration}/>
          <span>{data ? data.motor_left_pct?.toFixed(1)+'% duty':'Ready'}</span></div>
      </div>
    </div>
    <RealtimeChart history={trial} sessions={series} title="Pitch response" light studio/>
    <section className="panel studio-body">
      <div className="studio-actions"><h3>Matched samples</h3>
        <button className="text-button" disabled={!frame||running||error||trial.length<2} onClick={()=>download('studio-run.json',JSON.stringify(frame,null,2),'application/json')}><Download size={15}/>Export run</button>
      </div>
      <table><thead><tr><th>Controller</th><th>RMS tilt</th><th>Crossings</th><th>RMS duty</th></tr></thead>
        <tbody>{series.map(s=><Score key={s.id} {...s}/>)}</tbody></table>
      {frame && !running && !error && trial.length>1 && <SaveExperiment key={frame.source+frame.ms} frame={frame} save={save}/>}
      <p>Duty reached the limit on {frame?.limited??0} control steps. Studio exports include both traces and the expression.</p>
    </section>
  </div>;
}
