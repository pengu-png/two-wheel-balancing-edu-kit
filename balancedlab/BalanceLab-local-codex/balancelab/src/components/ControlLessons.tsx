import { useMemo, useState } from 'react';
import { lessons, loadProgress, meetsGoal, simulateLesson, storageKey, terms, topics, type Progress, type Topic } from '../lib/controlLessons';
import type { PID } from '../lib/types';
import { TraceView } from './ProportionalLesson';

export function useControlLessons() {
  const [states,setStates] = useState(()=>({
    damping:loadProgress('damping'), integral:loadProgress('integral'), tuning:loadProgress('tuning'),
  }));
  function save(topic:Topic,progress:Progress) {
    let warning = states[topic].warning;
    if (!warning) {
      try { localStorage.setItem(storageKey(topic),JSON.stringify(progress)); }
      catch { warning=true; }
    }
    setStates(current=>({...current,[topic]:{progress,warning}}));
  }
  return {states,save};
}

function Results({result,title}:{result:ReturnType<typeof simulateLesson>;title:string}) {
  const {kp,ki,kd}=result.pid;
  return <div>
    <TraceView trace={result} title={title}/>
    <p>Kp {kp} · Ki {ki} · Kd {kd}</p>
    <p>RMS tilt <b>{result.metrics.rms.toFixed(3)}°</b> · Final second <b>{result.fallen?'Unavailable':result.error.toFixed(3)+'°'}</b></p>
  </div>;
}

export function ControlLesson({topic,course,navigate}:{
  topic:Topic; course:ReturnType<typeof useControlLessons>; navigate:(page:string)=>void;
}) {
  const lesson=lessons[topic];
  const {progress,warning}=course.states[topic];
  const {prediction,pid,complete}=progress;
  const choices:Partial<Record<keyof PID,number[]>>=lesson.choices;
  const [draft,setDraft]=useState<PID>(()=>pid ?? {
    ...lesson.initial,...(topic==='damping'?{kd:2}:topic==='integral'?{ki:4}:{}),
  });
  const [hint,setHint]=useState(false);
  const base=useMemo(()=>simulateLesson(topic,lesson.initial),[topic,lesson]);
  const run=useMemo(()=>pid && simulateLesson(topic,pid),[topic,pid]);
  const passed=run && meetsGoal(topic,base,run);
  const next=topics[topics.indexOf(topic)+1];
  const changed=terms.some(k=>pid?.[k]!==draft[k]);
  return <section className="panel p-lesson">
    <div className="lesson-title"><div><small>SIMULATION ONLY</small><h2>{lesson.title}</h2></div>
      {complete && <span>Lesson complete</span>}</div>
    <p>Both runs start at an 8° lean. These trials use their own estimated model and gains.</p>
    {topic!=='damping' && <p>Both runs have a constant −2 percentage point drive offset and zero rolling drag. Final error is the average absolute tilt over the last second.</p>}
    {topic==='tuning' && <p><b>Target</b> · Finish eight seconds with RMS tilt ≤ 1.2° and final error ≤ 0.1°.</p>}
    {warning && <p role="alert">Progress will stay in this tab. Browser storage is unavailable or unreadable.</p>}
    {!prediction ? <div className="lesson-callout">
      <h3>{lesson.question}</h3>
      <div className="lesson-actions">{lesson.options.map(option=>
        <button className="button secondary" key={option} onClick={()=>course.save(topic,{prediction:option})}>{option}</button>)}</div>
    </div> : <>
      <p>Your prediction · {prediction}</p>
      <div className="lesson-callout">
        <h3>Reference gains · Kp {base.pid.kp} · Ki {base.pid.ki} · Kd {base.pid.kd}</h3>
        {terms.map(k=>choices[k] && <div className="lesson-actions" key={k}>
          {choices[k].map(value=><button key={value} className="button secondary" aria-pressed={draft[k]===value}
            onClick={()=>setDraft({...draft,[k]:value})}>K{k[1]} {value}</button>)}
        </div>)}
        <div className="lesson-actions"><button className="button primary" disabled={!changed}
          onClick={()=>{setHint(false);course.save(topic,{prediction,pid:draft,complete});}}>Run comparison</button></div>
      </div>
      {run && <>
        <div aria-live="polite">
          <h3>{run.fallen?'Fall limit reached':passed?'Goal reached':'Try another setting'}</h3>
          <p>{topic==='damping' ? 'Crossings changed from '+base.metrics.crossings+' to '+run.metrics.crossings+'.' :
            run.fallen?'The trial ended early. Increase damping or reduce integral gain.':
            'Final error changed from '+base.error.toFixed(3)+'° to '+run.error.toFixed(3)+'°.'} {lesson.explanation}</p>
          {topic==='tuning' && !passed && <p>Try Kp 32 and Kd 4. Increase Ki to counter the drive offset.</p>}
        </div>
        <div className="lesson-plots">
          <Results result={base} title="Reference"/>
          <Results key={JSON.stringify(pid)} result={run} title="Your trial"/>
        </div>
        {passed && !complete && <><h3>{lesson.check}</h3>
          <div className="lesson-actions">{lesson.answers.map((answer,i)=>
            <button key={answer} className="button secondary" onClick={()=>{
              if (i===lesson.correct) course.save(topic,{...progress,complete:true});
              else setHint(true);
            }}>{answer}</button>)}</div>
          {hint && <p role="status">{lesson.hint}</p>}</>}
        {complete && <button className="button primary" onClick={()=>navigate(next ?? 'Experiment Lab')}>
          {next?'Continue to '+lessons[next].title:'Explore challenges'}</button>}
      </>}
    </>}
  </section>;
}
