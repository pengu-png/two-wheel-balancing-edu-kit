import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, FlaskConical } from 'lucide-react';
import { experiment, gains, lessonKey, predictions, readLesson, type Gain, type Progress, type Trace } from '../lib/lesson';

export function useLesson() {
  const [state,setState] = useState(readLesson);
  function save(progress:Progress) {
    let warning = state.warning;
    if (!warning) {
      try { localStorage.setItem(lessonKey,JSON.stringify(progress)); }
      catch { warning = 'Could not save this lesson. Progress will stay in this tab.'; }
    }
    setState({progress,warning});
  }
  return {...state,save};
}
type Lesson = ReturnType<typeof useLesson>;

export function LessonLink({progress,open}:{progress:Progress; open:()=>void}) {
  return <section className="lesson-entry">
    <FlaskConical size={26}/><div><small>LESSON 01 · SIMULATION</small>
      <h2>Can a robot catch itself?</h2>
      <p>Release it from an 8° lean, then give the wheels a chance to help.</p>
    </div>
    <button className="button primary" onClick={open}>{progress.complete?'Review lesson':progress.prediction?'Continue lesson':'Start lesson'}<ArrowRight size={16}/></button>
  </section>;
}

export function TraceView({trace,title}:{trace:Omit<Trace,'kp'> & {kp:number};title?:string}) {
  const {samples,metrics} = trace;
  const [index,setIndex] = useState(samples.length-1);
  const sample = samples[index];
  const firstCrossing = samples.findIndex(s=>s.angle_deg<=0);
  const x = (ms:number)=>44+ms/(metrics.duration*1000)*410;
  const y = (angle:number)=>112-angle*2.2;
  const path = samples.map(s=>x(s.timestamp_ms)+','+y(s.angle_deg)).join(' ');
  return <section className="lesson-trace" aria-label={title ?? 'Pitch trace for Kp '+trace.kp}>
    <h3>{title ?? 'Kp = '+trace.kp} <span>{trace.fallen?'Fall limit reached':trace.metrics.duration+' s trial'}</span></h3>
    <svg viewBox="0 0 480 230" role="img" aria-label={'Pitch over '+metrics.duration+' seconds, '+metrics.crossings+' target crossings'}>
      {[-40,-20,0,20,40].map(deg=><g key={deg}>
        <text x="36" y={y(deg)+5} textAnchor="end">{deg}°</text>
        <path d={'M44 '+y(deg)+'h410'} stroke={deg?'#dbe1eb':'#64748b'} strokeDasharray={deg?'':'5 4'}/>
      </g>)}
      <polyline points={path} fill="none" stroke={trace.kp?'#5147c6':'#b45309'} strokeWidth="3" strokeLinejoin="round"/>
      <path d={'M'+x(sample.timestamp_ms)+' 24v176'} stroke="#0f766e"/>
      <circle cx={x(sample.timestamp_ms)} cy={y(sample.angle_deg)} r="5" fill="#0f766e"/>
      <text x="44" y="222">0 s</text><text x="454" textAnchor="end" y="222">{metrics.duration} s</text>
    </svg>
    <label>Inspect sample <output>{(sample.timestamp_ms/1000).toFixed(2)} s · {sample.angle_deg.toFixed(1)}°</output>
      <input aria-label={'Inspect '+(title ?? 'Kp '+trace.kp)+' sample'} type="range" style={{background:'linear-gradient(to right,#0f766e '+100*index/(samples.length-1)+'%,#dbe1eb 0)'}} min="0" max={samples.length-1} value={index}
        aria-valuetext={sample.timestamp_ms+' milliseconds, '+sample.angle_deg.toFixed(1)+' degrees'} onChange={e=>setIndex(e.target.valueAsNumber)}/>
    </label>
    <p>Angular velocity <b>{sample.angular_velocity_dps?.toFixed(1)}°/s</b></p>
    {firstCrossing>0 && <button className="text-button" onClick={()=>setIndex(firstCrossing)}>Inspect first crossing</button>}
    <p>Peak tilt <b>{metrics.peak.toFixed(1)}°</b> · Crossings <b>{metrics.crossings}</b></p>
  </section>;
}

export function ProportionalLesson({lesson,available,settings,next}:{
  lesson:Lesson; available:boolean; settings:()=>void; next:()=>void;
}) {
  const {progress,save,warning} = lesson;
  const {prediction,gain,complete} = progress;
  const [choice,setChoice] = useState(prediction);
  const [selected,setSelected] = useState<Gain>(gain ?? 32);
  const [retry,setRetry] = useState(false);
  const baseline = useMemo(()=>prediction ? experiment(0) : null,[prediction]);
  const run = useMemo(()=>gain ? experiment(gain) : null,[gain]);
  const step = complete?3:run?2:baseline?1:0;
  const oscillates = run && run.metrics.crossings>1 && run.metrics.recovery===null && !run.fallen;
  return <section className="panel p-lesson" aria-label="Proportional control lesson">
    <div className="lesson-title"><div><small>LESSON 01 · SIMULATION ONLY</small><h2>Can a robot catch itself?</h2></div>
      <span>{complete?'Lesson complete':step+' of 3 complete'}</span></div>
    <div className="lesson-steps">{['Predict','Experiment','Explain'].map((title,i)=>
      <div key={title} aria-current={step===i?'step':undefined} data-done={step>i}>{step>i?'✓ ':i+1+' '}{title}</div>)}</div>
    <p>These short trials use the default estimated robot. Your dashboard PID, physics settings and recordings stay separate.</p>
    {warning && <p role="alert">{warning}</p>}
    {!available ? <div className="lesson-callout">Choose Simulation in Settings to run the lesson. Finish any recording before switching sources.
      <button className="button secondary" onClick={settings}>Open settings</button></div> : <>
      {!baseline && <div className="lesson-predict">
        <svg viewBox="0 0 260 180" role="img" aria-label="Body leaning eight degrees to the right above the wheel">
          <path d="M25 157H235M120 18V156" stroke="#8394ae" strokeDasharray="5 4"/>
          <g transform="rotate(8 120 135)">
            <rect x="96" y="23" width="48" height="112" rx="12" fill="#524bc4"/>
            <rect x="104" y="32" width="32" height="26" rx="6" fill="#c7d2fe"/>
            <circle cx="120" cy="76" r="6" fill="#fcd34d"/>
            <circle cx="120" cy="135" r="22" fill="#24304c"/><circle cx="120" cy="135" r="10" fill="#99f6e4"/>
          </g>
          <path d="M129 76h48v27m-5-6 5 6 5-6" fill="none" stroke="#a16207" strokeWidth="2"/>
          <text x="186" y="97">Gravity</text><text x="78" y="35">8°</text>
        </svg>
        <fieldset><legend>With the motors off, what happens when you let go?</legend>
          <p>The centre of mass sits just ahead of the axle. Start from rest.</p>
          {predictions.map(option=><label key={option}><input type="radio" name="prediction" checked={choice===option} onChange={()=>setChoice(option)}/>{option}</label>)}
          <button className="button primary" disabled={!choice} onClick={()=>save({prediction:choice})}>Release robot</button>
        </fieldset>
      </div>}
      {baseline && <>
        <p>Each plot ends at four seconds or at the fall limit. Check the time axis on each.</p><div className="lesson-plots"><TraceView trace={baseline}/>
          {run && <TraceView key={gain} trace={run}/>}
        </div>
        <p role="status">You predicted “{prediction}”. {prediction===predictions[0]?'That matches the trace.':'Look at how the angle grows.'} Gravity pulls the displaced body farther from upright. With no motor torque the model hit {baseline.metrics.peak.toFixed(0)}° in {baseline.metrics.duration} s.</p>
        <div className="lesson-callout">
          <h3>Move the wheels under the lean</h3>
          <p>Proportional control makes the correction grow with tilt. At 8°, Kp = {selected} requests {(8*.12*selected).toFixed(1)}% duty in this model. Ki and Kd stay at zero.</p>
          <div className="lesson-actions">{gains.map(k=><button key={k} className="button secondary" aria-pressed={selected===k} onClick={()=>setSelected(k)}>Kp {k}</button>)}
          <button className="button primary" disabled={selected===gain} onClick={()=>{setRetry(false);save({prediction,gain:selected,...(complete?{complete:true}:{})});}}>Run P control</button></div>
        </div>
        {run && <div className="lesson-check" aria-live="polite">
          <p>With Kp = {gain}, the robot crossed upright {run.metrics.crossings} times in {run.metrics.duration} s. {run.metrics.recovery===null?'It never finished with two steady seconds within ±2° and ±3°/s.':'It reached the steady band.'} Inspect the first crossing. Is the body still rotating as it passes 0°?</p>
          {oscillates && !complete && <><h3>Why does the robot keep crossing upright?</h3>
            <div className="lesson-actions"><button className="button secondary" onClick={()=>setRetry(true)}>The correction stays constant</button>
            <button className="button secondary" onClick={()=>save({prediction,gain,complete:true})}>It still has momentum at zero tilt</button></div>
            {retry && <p>Try again. At zero tilt the proportional command drops to zero. What happens to the motion already underway?</p>}</>}
          {complete && <><h3><CheckCircle2 size={18}/> Momentum carries it through</h3>
            <p>Kp reacts to tilt. At upright, the correction vanishes even when the body is rotating. A derivative term can use that rotation to damp the swing.</p>
            <button className="button primary" onClick={next}>Continue to damping<ArrowRight size={16}/></button></>}
        </div>}
      </>}
    </>}
  </section>;
}
