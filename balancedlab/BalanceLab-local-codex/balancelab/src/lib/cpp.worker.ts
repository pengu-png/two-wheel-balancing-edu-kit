import { translationUnit } from './cpp';
import { createRun, duration } from './studio';

self.onmessage = async ({data}:{data:{source:string;compiler:string}})=>{
  let diagnostics = '';
  try {
    const {runClang}:{runClang:import('@yowasp/clang').Command} = await import(/* @vite-ignore */ data.compiler);
    const files = await runClang([
      'clang++','-std=c++17','-nostdlib','-fno-exceptions','-fno-rtti',
      '-Werror=return-type','-Wl,--no-entry','-Wl,--export=step','-Wl,--max-memory=4194304',
      'main.cpp','-o','trial.wasm',
    ],{'main.cpp':translationUnit(data.source)},{
      stderr:bytes=>{ if (bytes && diagnostics.length<2000) diagnostics+=new TextDecoder().decode(bytes); },
    });
    const bytes = files?.['trial.wasm'];
    if (!(bytes instanceof Uint8Array)) throw Error('No controller module produced.');
    const module = await WebAssembly.compile(new Uint8Array(bytes));
    if (WebAssembly.Module.imports(module).length) throw Error('External imports are unavailable.');
    self.postMessage({phase:'execute'});
    const instance = await WebAssembly.instantiate(module,{});
    const step = instance.exports.step;
    if (typeof step!=='function') throw Error('Missing controller entry point.');
    const run = createRun(data.source,s=>step(s.pitch,s.rate,s.position,s.speed,s.time));
    const frames = [];
    for (let ms=0;ms<duration;ms+=100) {
      const frame = run.advance();
      frames.push(frame);
      if (frame.fallen) break;
    }
    self.postMessage({frames});
  } catch (error) {
    self.postMessage({error:diagnostics.trim() || String(error)});
  }
};
