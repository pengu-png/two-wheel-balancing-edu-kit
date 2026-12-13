import { useEffect, useRef, useState } from 'react';
import { createRun, duration, templates, type Frame } from './studio';

import { cppExamples } from './cpp';
export const examples = {...templates,...cppExamples};
type Template = keyof typeof examples;
export function useStudio() {
  const [drafts,setDrafts] = useState(examples);
  const [tab,setTab] = useState<Template>('PD');
  const [frame,setFrame] = useState<Frame|null>(null);
  const [message,setMessage] = useState('Ready. Run the expression to compare it with PID.');
  const [running,setRunning] = useState(false);
  const [error,setError] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval>|undefined>(undefined);
  const source = drafts[tab];
  const cpp = Object.hasOwn(cppExamples,tab);
  const worker = useRef<Worker|null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  function cleanup() {
    worker.current?.terminate();
    worker.current = null;
    clearTimeout(timeout.current);
    clearInterval(timer.current);
    timer.current = undefined;
  }
  useEffect(()=>cleanup,[]);

  function finish(text:string,invalid=false) {
    cleanup();
    setRunning(false);
    setError(invalid);
    setMessage(text);
  }
  function stop() {
    if (worker.current || timer.current!==undefined) finish('Stopped. Run again to start from 8°.');
  }
  function reset() {
    finish('Trial reset. Your controller is ready to run.');
    setFrame(null);
  }
  function compile() {
    if (!source.trim() || source.length>8192) throw Error('Enter 1-8192 characters of C++.');
    const task = new Worker(new URL('./cpp.worker.ts',import.meta.url),{type:'module'});
    worker.current = task;
    setRunning(true);
    setMessage('Compiling C++17 locally. First use loads the Clang compiler.');
    timeout.current = setTimeout(()=>finish('Compilation timed out.',true),45000);
    task.onerror = event=>{
      if (worker.current===task) finish(event.message || 'Could not start the local compiler.',true);
    };
    task.onmessage = ({data})=>{
      if (worker.current!==task) return;
      clearTimeout(timeout.current);
      if (data.error) return finish(data.error,true);
      if (data.phase==='execute') {
        timeout.current = setTimeout(()=>finish('Execution timed out. Check for an infinite loop.',true),2000);
        return;
      }
      const frames:Frame[] = data.frames;
      task.terminate();
      worker.current = null;
      setMessage('Compiled. Playing the simulated trial.');
      let index = 0;
      timer.current = setInterval(()=>{
        const next = frames[index++];
        setFrame(next);
        if (next.fallen) finish('Fall limit reached at '+next.ms/1000+' s. Both traces end here.');
        else if (index===frames.length) finish('Complete. C++ trial and baseline used the same push.');
      },100);
    };
    task.postMessage({source,compiler:new URL('compiler/bundle.js',document.baseURI).href});
  }
  function run() {
    reset();
    try {
      if (cpp) return compile();
      const trial = createRun(source);
      setFrame(trial.snapshot());
      setRunning(true);
      setMessage('Running both controllers at 200 simulated steps per second.');
      timer.current = setInterval(()=>{
        try {
          const next = trial.advance();
          setFrame(next);
          if (next.fallen) finish('Fall limit reached at '+next.ms/1000+' s. Both traces end here.');
          else if (next.ms===duration) finish('Complete. Both controllers received the same push at 2 s.');
        } catch (reason) {
          finish((reason as Error).message+' Trial aborted.',true);
        }
      },100);
    } catch (reason) {
      finish((reason as Error).message,true);
    }
  }
  function loadExpression(value:string,isCpp=false) {
    reset();
    const target = isCpp===cpp ? tab : isCpp ? 'PD check' : 'PD';
    setTab(target);
    setDrafts(previous=>({...previous,[target]:value}));
    setMessage('Saved controller loaded into the '+target+' editor.');
  }
  function edit(value:string) {
    setDrafts(previous=>({...previous,[tab]:value}));
    if (error) finish('Edited. Run to validate the expression.');
  }
  return {cpp,loadExpression,source,frame,running,message,error,tab,edit,run,stop,reset,
    select:(key:Template)=>{ reset(); setTab(key); }};
}
