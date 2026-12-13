import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { defaults, keys, limits, validate, type Parameters } from '../lib/physics';

export function PhysicsPanel({current,locked,apply}:{
  current:Parameters; locked:boolean; apply:(p:Parameters)=>void;
}) {
  const [draft,setDraft] = useState(current);
  return <section className="panel physics-panel">
    <div className="panel-head"><h2><SlidersHorizontal size={16}/>Simulation physics</h2></div>
    <form className="settings-content" onSubmit={event=>{
      event.preventDefault();
      if (!locked && validate(draft)) apply(draft);
    }}>
      <p>Estimated values · 200 Hz model. Apply resets motion and clears the trace. Your PID settings stay in place.</p>
      <div className="physics-inputs">{keys.map(key=>{
        const [label,min,max,step] = limits[key];
        return <label key={key}>{label}
          <input className="text-input mono" type="number" required min={min} max={max} step={step}
            value={Number.isFinite(draft[key]) ? draft[key] : ''}
            onChange={event=>setDraft({...draft,[key]:event.target.valueAsNumber})}/>
        </label>;
      })}</div>
      <div className="physics-actions">
        <button className="button primary" disabled={locked} type="submit">Apply physics</button>
        <button className="button secondary" type="button" onClick={()=>setDraft(defaults)}>Load estimates</button>
      </div>
      {locked && <p>Finish the recording or pending action before applying changes.</p>}
    </form>
  </section>;
}
