import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import App from '../src/App';
import {SimulationProvider} from '../src/lib/providers';
import type {Session} from '../src/lib/types';

function button(text:string,scope:ParentNode=document):HTMLButtonElement {
  const found=[...scope.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.trim()===text);
  assert.ok(found,`Button not found: ${text}`);return found;
}
async function click(b:HTMLElement){await act(async()=>b.click());}
async function input(id:string,value:string){await act(async()=>{const node=document.getElementById(id) as HTMLInputElement;assert.ok(node,id);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(node,value);node.dispatchEvent(new Event('input',{bubbles:true}));});}
async function select(id:string,value:string){await act(async()=>{const node=document.getElementById(id) as HTMLSelectElement;assert.ok(node,id);node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}));});}
async function mount():Promise<Root>{localStorage.clear();document.body.innerHTML='<div id="root"></div>';const root=createRoot(document.getElementById('root')!);await act(async()=>root.render(<App/>));return root;}
async function nav(label:string) {
  await click(button(label,document.querySelector('nav[aria-label="Workspace sections"]')!));
}
async function tool(label:string) { await click(button(label,document.querySelector('.section-tools')!)); }
test('sections reuse the provider, gains and animated twin',async t=>{
  t.mock.timers.enable({apis:['setInterval']});const connection=t.mock.method(SimulationProvider.prototype,'connect');const root=await mount();t.after(async()=>{await act(async()=>root.unmount());});
  assert.ok(document.querySelector('.student-theme'));assert.match(document.querySelector('h1')!.textContent!,/Robot overview/);
  await act(async()=>{for(let i=0;i<5;i++)t.mock.timers.tick(50);});
  const pose=document.querySelector('.robot-svg g[style]')!.getAttribute('style');assert.ok(pose?.includes('rotate'));
  await input('friendly-kp','42');assert.equal((document.getElementById('friendly-kp') as HTMLInputElement).value,'42');
  assert.match(document.querySelector('.student-controls')!.textContent!,/Applied: 32.0/);
  await click(button('Apply settings'));assert.match(document.querySelector('.student-controls')!.textContent!,/Applied: 42.0/);
  await nav('Guided Learning');assert.match(document.querySelector('.pid-learning-cards')!.textContent!,/Kp · Proportional/);
  assert.equal((document.getElementById('friendly-kp') as HTMLInputElement).value,'42');
  await nav('Real-time Telemetry');assert.equal(document.querySelectorAll('.telemetry-card').length,6);
  assert.equal((document.getElementById('kp-number') as HTMLInputElement).value,'42');
  await act(async()=>{for(let i=0;i<10;i++)t.mock.timers.tick(50);});
  assert.notEqual(document.querySelector('.robot-svg g[style]')!.getAttribute('style'),pose);
  await nav('Overview');assert.equal((document.getElementById('friendly-kp') as HTMLInputElement).value,'42');assert.equal(connection.mock.callCount(),1);
  await click(button('Take a quick tour'));assert.ok(document.querySelector('[role="dialog"]'));
  await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  assert.equal(document.querySelector('[role="dialog"]'),null);
});

test('guided trials record real simulated samples, save predictions and compare in both interfaces',async t=>{
  t.mock.timers.enable({apis:['setInterval']});const root=await mount();t.after(async()=>{await act(async()=>root.unmount());});
  await act(async()=>t.mock.timers.tick(200));await nav('Guided Learning');await tool('Challenges');
  await select('prediction','The robot will cross the target fewer times.');
  await click(button('Start challenge'));
  await nav('Real-time Telemetry');assert.ok(document.querySelector('.recording-float'));await nav('Overview');
  await act(async()=>{for(let i=0;i<242;i++)t.mock.timers.tick(50);});
  assert.ok(document.querySelector('[aria-labelledby="save-title"]'));assert.match(document.querySelector('.trial-feedback')!.textContent!,/Full 12-second test/);
  await click(button('Save experiment'));let saved=JSON.parse(localStorage.getItem('balancelab.sessions.v1')!) as Session[];
  assert.equal(saved.length,1);assert.equal(saved[0].protocol,'push-v1');assert.equal(saved[0].completed,true);assert.equal(saved[0].prediction,'The robot will cross the target fewer times.');assert.ok(saved[0].samples.length>=240);
  await nav('Guided Learning');await tool('Challenges');await input('friendly-kd','6');await click(button('Apply settings'));await click(button('Retry this challenge'));
  await act(async()=>{for(let i=0;i<242;i++)t.mock.timers.tick(50);});await click(button('Save experiment'));
  saved=JSON.parse(localStorage.getItem('balancelab.sessions.v1')!);assert.equal(saved.length,2);assert.equal(saved[1].pid.kd,6);
  await tool('My discoveries');assert.ok(document.querySelector('.before-after'));assert.doesNotMatch(document.querySelector('.comparison-takeaways')!.textContent!,/different or incomplete/);assert.match(document.querySelector('.comparison-takeaways')!.textContent!,/target/);
  await nav('Real-time Telemetry');await tool('Recordings');assert.equal(document.querySelectorAll('.results-table tbody tr').length,2);
});

test('live bench renders signed PWM independently of DISARMED and emits no commands',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout']});
  const original=globalThis.WebSocket;
  const sent:string[]=[];
  class Socket {
    static OPEN=1; static instance:Socket; readyState=1;
    onopen?:()=>void; onmessage?:(event:{data:string})=>void;
    constructor(){Socket.instance=this;}
    send(frame:string){sent.push(frame);} close(){this.readyState=3;}
  }
  globalThis.WebSocket=Socket as unknown as typeof WebSocket;
  const root=await mount();
  t.after(async()=>{await act(async()=>root.unmount());globalThis.WebSocket=original;});
  await click(document.querySelector<HTMLButtonElement>('[aria-label="Settings"]')!);
  await click(button('Live benchRead-only ESP32 telemetry'));
  const ws=Socket.instance;
  await act(async()=>{ws.onopen?.();ws.onmessage?.({data:JSON.stringify({type:'telemetry',timestamp_ms:100,angle_deg:1.2,target_deg:0,state:'DISARMED',motor_left_pct:-20})});t.mock.timers.tick(100);});
  await nav('Overview');await click(button('BalanceGuard'));
  const dialog=document.querySelector('[role="dialog"]')!;
  assert.match(dialog.textContent!,/Controller stateDISARMED/);
  assert.match(dialog.textContent!,/Left commanded PWM-20.0%/);
  assert.match(dialog.textContent!,/Right commanded PWMUnknown/);
  assert.match(dialog.textContent!,/Physical motor supplyUnknown/);
  assert.match(dialog.textContent!,/Software emergency stopUnavailable/);
  await act(async()=>t.mock.timers.tick(2600));
  assert.match(dialog.textContent!,/Left commanded PWMUnknown/);
  assert.match(dialog.textContent!,/Controller stateUnknown/);
  assert.deepEqual(sent,[]);
});
test('safety stop interrupts a challenge and never saves it as a complete comparison trial',async t=>{
 t.mock.timers.enable({apis:['setInterval']});const root=await mount();t.after(async()=>{await act(async()=>root.unmount());});
 await act(async()=>t.mock.timers.tick(200));await nav('Guided Learning');await tool('Challenges');await click(button('Start challenge'));
 await act(async()=>{for(let i=0;i<25;i++)t.mock.timers.tick(50);});
 await click(button('Emergency stop',document.querySelector('.topbar')!));assert.ok(document.querySelector('[aria-labelledby="save-title"]'));assert.match(document.querySelector('.trial-feedback')!.textContent!,/Incomplete or interrupted/);
 await click(button('Save experiment'));const saved=JSON.parse(localStorage.getItem('balancelab.sessions.v1')!) as Session[];assert.equal(saved[0].completed,false);assert.equal(saved[0].protocol,undefined);assert.equal(document.querySelector('.recording-float'),null);
});
