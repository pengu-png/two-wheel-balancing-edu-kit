import { useEffect, useState } from 'react';
import { display, experimentCSV, experimentsKey, measure, outcome, readExperiments, report, sameConditions, saveExperiment, type Experiment } from '../lib/experiments';
import { download } from '../lib/storage';
import type { Frame } from '../lib/studio';
import { RealtimeChart } from './RealtimeChart';

export function useExperiments() {
  const [library,setLibrary] = useState(readExperiments);
  useEffect(()=>{
    const refresh = (event:StorageEvent)=>{
      if (event.key===experimentsKey || event.key===null) setLibrary(readExperiments());
    };
    window.addEventListener('storage',refresh);
    return ()=>window.removeEventListener('storage',refresh);
  },[]);
  function save(name:string,frame:Frame) {
    const entries = saveExperiment(name,frame);
    setLibrary({entries,raw:null,issue:''});
  }
  return {...library,save};
}

export function SaveExperiment({frame,save}:{frame:Frame;save:ReturnType<typeof useExperiments>['save']}) {
  const [name,setName] = useState('');
  const [message,setMessage] = useState('');
  return <form className="studio-actions" onSubmit={event=>{
    event.preventDefault();
    try { save(name,frame); setName(''); setMessage('Saved to Experiment Library.'); }
    catch (reason) { setMessage('Save failed. '+(reason as Error).message); }
  }}>
    <label htmlFor="experiment-name">Experiment name</label>
    <input className="text-input" id="experiment-name" value={name} maxLength={80} required onChange={event=>{
      setName(event.target.value); setMessage('');
    }}/>
    <button className="button primary" disabled={!name.trim()}>Save experiment</button>
    {message && <p role="status">{message}</p>}
  </form>;
}

export function ExperimentLibrary({library,load,openStudio}:{
  library:ReturnType<typeof useExperiments>;load:(source:string,cpp:boolean)=>void;openStudio:()=>void;
}) {
  const [selected,setSelected] = useState<string[]>([]);
  const runs = library.entries.filter(entry=>selected.includes(entry.id));
  const matched = runs.length>1 && runs.every(run=>sameConditions(runs[0].frame,run.frame));
  const complete = matched && runs.every(run=>outcome(run.frame)==='Complete');
  function exportEntry(entry:Experiment) {
    download('balancelab-experiment.json',JSON.stringify(entry,null,2),'application/json');
  }
  return <div className="control-studio">
    <section className="panel studio-body">
      <h2>Saved Studio experiments</h2>
      <p>Review the executed controller and compare up to four trials. Experiments are stored in this browser.</p>
      {library.issue && <p role="alert">{library.issue}{library.raw!==null && <> <button className="text-button"
        onClick={()=>download('experiment-library-backup.json',library.raw!,'application/json')}>Download storage backup</button></>}</p>}
      {!library.entries.length && <button className="button secondary" onClick={openStudio}>Open Studio</button>}
      {library.entries.map(entry=><article className="experiment-entry" key={entry.id}>
        <label><input type="checkbox" checked={selected.includes(entry.id)}
          disabled={runs.length===4 && !selected.includes(entry.id)} onChange={event=>{
            setSelected(event.target.checked ? [...selected,entry.id] : selected.filter(id=>id!==entry.id));
          }}/> Compare {entry.name}</label>
        <p>{outcome(entry.frame)} · {entry.frame.ms/1000} s · {new Date(entry.date).toLocaleString()}</p>
        <details><summary>{entry.frame.language==='cpp17'?'C++17 controller':'Controller expression'}</summary><pre>{entry.frame.source}</pre></details>
        <div className="studio-actions">
          <button className="button secondary" onClick={()=>load(entry.frame.source,entry.frame.language==='cpp17')}>Use controller</button>
          <button className="text-button" onClick={()=>download('balancelab-traces.csv',experimentCSV(entry),'text/csv')}>CSV traces</button>
          <button className="text-button" onClick={()=>exportEntry(entry)}>JSON run</button>
        </div>
      </article>)}
    </section>
    {runs.length>0 && <>
      <RealtimeChart history={[]} sessions={runs.map(run=>({id:run.id,name:run.name,samples:run.frame.trial}))} title="Saved pitch responses" light studio/>
      <section className="panel studio-body">
        <h3>Experiment report</h3>
        <p>{complete?'Complete runs under matching conditions.':runs.length===1?'Results for the selected trial.':'Compare traces in context. A trial ended early or used different conditions.'}</p>
        <p>Recovery requires a final two seconds within ±2° and ±3°/s after the scheduled push.</p>
        <div className="experiment-table"><table>
          <thead><tr><th scope="col">Experiment</th><th scope="col">RMS tilt</th><th scope="col">RMS duty</th><th scope="col">Recovery</th><th scope="col">Crossings</th></tr></thead>
          <tbody>{runs.map(run=>{
            const result = measure(run.frame.trial);
            return <tr key={run.id}><th scope="row">{run.name}</th><td>{display(result.rms,'°')}</td>
              <td>{display(result.rmsDuty,'%')}</td><td>{display(result.recovery,' s')}</td><td>{result.crossings??'Unavailable'}</td></tr>;
          })}</tbody>
        </table></div>
        <button className="button primary" onClick={()=>download('balancelab-experiment-report.txt',report(runs))}>Download report</button>
      </section>
    </>}
  </div>;
}
