import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import App from '../src/App';
import {SimulationProvider,WebSocketProvider} from '../src/lib/providers';
import {telemetryCSV} from '../src/lib/storage';
import type {Session} from '../src/lib/types';

function button(text:string,scope:ParentNode=document):HTMLButtonElement {
  const found=[...scope.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.trim()===text);
  assert.ok(found,`Button not found: ${text}`);return found;
}
async function click(b:HTMLElement){await act(async()=>b.click());}
async function input(id:string,value:string){await act(async()=>{const node=document.getElementById(id) as HTMLInputElement;assert.ok(node,id);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(node,value);node.dispatchEvent(new Event('input',{bubbles:true}));});}
async function select(id:string,value:string){await act(async()=>{const node=document.getElementById(id) as HTMLSelectElement;assert.ok(node,id);node.value=value;node.dispatchEvent(new Event('change',{bubbles:true}));});}
async function mount():Promise<Root>{localStorage.clear();document.body.innerHTML='<div id="root"></div>';const root=createRoot(document.getElementById('root')!);await act(async()=>root.render(<App/>));return root;}
async function nav(label:string){const b=[...document.querySelectorAll<HTMLButtonElement>('.sidebar nav button')].find(b=>b.querySelector('span')?.textContent===label);assert.ok(b,`Sidebar nav not found: ${label}`);await click(b);}
async function learning(name:string){await nav(name);}
async function engineerTab(name:string){const b=[...document.querySelectorAll<HTMLButtonElement>('.engineer-tabs button')].find(b=>b.textContent?.trim()===name);assert.ok(b,`Engineer tab not found: ${name}`);await click(b);}

test('Play is default; all modes reuse the same provider, gains and animated twin',async t=>{
  t.mock.timers.enable({apis:['setInterval']});const connection=t.mock.method(SimulationProvider.prototype,'connect');const root=await mount();t.after(async()=>{await act(async()=>root.unmount());});
  assert.ok(document.querySelector('.student-theme'));assert.equal(document.querySelector('h1')!.textContent,'Play');
  const navLabels=[...document.querySelectorAll('.sidebar nav button span:first-of-type')].map(n=>n.textContent);
  assert.deepEqual(navLabels,['Play','Learn','Engineer','Experiments','Results','Settings']);
  assert.equal(document.querySelector('#response-story .chart-container'),null);
  await act(async()=>{for(let i=0;i<5;i++)t.mock.timers.tick(50);});
  const pose=document.querySelector('.robot-svg g[style]')!.getAttribute('style');assert.ok(pose?.includes('rotate'));
  await input('friendly-kp','42');assert.equal((document.getElementById('friendly-kp') as HTMLInputElement).value,'42');
  assert.match(document.querySelector('.student-controls')!.textContent!,/Applied: 32.0/);
  await click(button('Apply settings'));assert.match(document.querySelector('.student-controls')!.textContent!,/Applied: 42.0/);
  await learning('Learn');assert.equal(document.querySelector('h1')!.textContent,'What does Kp change?');
  assert.ok(document.querySelector('#learn-prediction'));
  assert.ok(document.querySelector('#response-story.is-always-open .chart-container'));
  assert.equal((document.getElementById('friendly-kp') as HTMLInputElement).value,'42');
  const kiTab=[...document.querySelectorAll<HTMLButtonElement>('.lesson-tabs button')].find(b=>b.textContent?.includes('Long-term Correction'))!;
  await click(kiTab);assert.equal(document.querySelector('h1')!.textContent,'What does Ki change?');
  await learning('Engineer');assert.ok(document.querySelector('.engineer-theme'));assert.equal(document.querySelectorAll('.telemetry-card').length,6);
  assert.equal((document.getElementById('kp-number') as HTMLInputElement).value,'42');
  await act(async()=>{for(let i=0;i<10;i++)t.mock.timers.tick(50);});
  assert.notEqual(document.querySelector('.robot-svg g[style]')!.getAttribute('style'),pose);
  await learning('Play');assert.equal((document.getElementById('friendly-kp') as HTMLInputElement).value,'42');assert.equal(connection.mock.callCount(),1);
  await click(button('Quick tour'));assert.ok(document.querySelector('[role="dialog"]'));
  await act(async()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  assert.equal(document.querySelector('[role="dialog"]'),null);
});

test('guided trials record real simulated samples, save predictions and compare in both interfaces',async t=>{
  t.mock.timers.enable({apis:['setInterval']});const root=await mount();t.after(async()=>{await act(async()=>root.unmount());});
  await act(async()=>t.mock.timers.tick(200));await nav('Experiments');
  await select('prediction','The robot will cross the target fewer times.');
  await click(button('Start challenge'));
  await learning('Engineer');assert.ok(document.querySelector('.recording-float'));await learning('Play');
  await act(async()=>{for(let i=0;i<242;i++)t.mock.timers.tick(50);});
  assert.ok(document.querySelector('[aria-labelledby="save-title"]'));assert.match(document.querySelector('.trial-feedback')!.textContent!,/Full 12-second test/);
  await click(button('Save experiment'));let saved=JSON.parse(localStorage.getItem('balancelab.sessions.v1')!) as Session[];
  assert.equal(saved.length,1);assert.equal(saved[0].protocol,'push-v1');assert.equal(saved[0].completed,true);assert.equal(saved[0].prediction,'The robot will cross the target fewer times.');assert.ok(saved[0].samples.length>=240);
  await nav('Experiments');
  await input('friendly-kd','6');await click(button('Apply settings'));await click(button('Retry this challenge'));
  await act(async()=>{for(let i=0;i<242;i++)t.mock.timers.tick(50);});await click(button('Save experiment'));
  saved=JSON.parse(localStorage.getItem('balancelab.sessions.v1')!);assert.equal(saved.length,2);assert.equal(saved[1].pid.kd,6);
  await nav('Results');assert.ok(document.querySelector('.before-after'));assert.doesNotMatch(document.querySelector('.comparison-takeaways')!.textContent!,/different or incomplete/);assert.match(document.querySelector('.comparison-takeaways')!.textContent!,/target/);
  await learning('Engineer');await nav('Results');assert.equal(document.querySelectorAll('.results-table tbody tr').length,2);
});

test('live controls require confirmation, firmware ack and fresh data; simulation pushes stay disabled',async t=>{
  t.mock.timers.enable({apis:['Date','setInterval','setTimeout']});const original=globalThis.WebSocket;
  class Socket {static OPEN=1;static instance:Socket;readyState=1;onopen?:()=>void;onmessage?:(event:{data:string})=>void;onclose?:()=>void;onerror?:()=>void;sent:string[]=[];constructor(_url:string){Socket.instance=this;}send(data:string){this.sent.push(data);}close(){this.readyState=3;}}
  globalThis.WebSocket=Socket as unknown as typeof WebSocket;
  const root=await mount();t.after(async()=>{await act(async()=>root.unmount());globalThis.WebSocket=original;});
  await act(async()=>t.mock.timers.tick(200));await nav('Settings');await click(button('Live robotESP32 WebSocket telemetry'));
  const ws=Socket.instance;await act(async()=>ws.onopen?.());await nav('Play');
  assert.match(document.querySelector('.robot-friendly-feedback')!.textContent!,/Waiting for fresh/);assert.equal(button('Give the robot a push!Simulation-only nudge').disabled,true);
  await act(async()=>{ws.onmessage?.({data:JSON.stringify({type:'telemetry',timestamp_ms:100,angle_deg:1.2,target_deg:0,state:'ARMED',angular_velocity_dps:0})});t.mock.timers.tick(100);});
  assert.equal(document.querySelector('.angle-readout strong')!.textContent,'1.20°');
  await click(button('Start control'));assert.ok(document.querySelector('[aria-labelledby="live-confirm-title"]'));assert.equal(ws.sent.length,0);await click(button('Cancel'));assert.equal(ws.sent.length,0);
  await click(button('Apply settings'));await click(button('Confirm & send'));assert.equal(ws.sent.length,1);const cmd=JSON.parse(ws.sent[0]);assert.equal(cmd.action,'pid');assert.match(document.querySelector('.student-controls')!.textContent!,/Applied: Unknown/);
  await act(async()=>ws.onmessage?.({data:JSON.stringify({type:'ack',id:cmd.id,ok:true})}));assert.match(document.querySelector('.student-controls')!.textContent!,/Applied: 32.0/);
  await click(button('Start control'));const dialog=document.querySelector('[aria-labelledby="live-confirm-title"]')!;await click(button('Emergency stop',dialog));
  assert.equal(document.querySelector('[aria-labelledby="live-confirm-title"]'),null);const stop=JSON.parse(ws.sent.at(-1)!);assert.equal(stop.action,'estop');await act(async()=>ws.onmessage?.({data:JSON.stringify({type:'ack',id:stop.id,ok:true})}));
  await act(async()=>t.mock.timers.tick(2500));assert.match(document.querySelector('.robot-friendly-feedback')!.textContent!,/Waiting for fresh/);assert.equal(button('Start control').disabled,true);
});

test('safety stop interrupts a challenge and never saves it as a complete comparison trial',async t=>{
 t.mock.timers.enable({apis:['setInterval']});const root=await mount();t.after(async()=>{await act(async()=>root.unmount());});
 await act(async()=>t.mock.timers.tick(200));await nav('Experiments');await click(button('Start challenge'));
 await act(async()=>{for(let i=0;i<25;i++)t.mock.timers.tick(50);});
 await click(button('Emergency stop',document.querySelector('.topbar')!));assert.ok(document.querySelector('[aria-labelledby="save-title"]'));assert.match(document.querySelector('.trial-feedback')!.textContent!,/Incomplete or interrupted/);
 await click(button('Save experiment'));const saved=JSON.parse(localStorage.getItem('balancelab.sessions.v1')!) as Session[];assert.equal(saved[0].completed,false);assert.equal(saved[0].protocol,undefined);assert.equal(document.querySelector('.recording-float'),null);
});

test('wireless zero requires disarmed fixture telemetry and confirmation',async t=>{
  const original=globalThis.WebSocket;
  class Socket {
    static OPEN=1;static instance:Socket;readyState=1;sent:string[]=[];
    onmessage?:(event:{data:string})=>void;
    constructor(){Socket.instance=this;}
    send(s:string){this.sent.push(s);}
    close(){this.readyState=3;}
    emit(data:object){this.onmessage?.({data:JSON.stringify(data)});}
  }
  globalThis.WebSocket=Socket as unknown as typeof WebSocket;
  const root=await mount();t.after(async()=>{await act(async()=>root.unmount());globalThis.WebSocket=original;});
  await learning('Engineer');await nav('Settings');await click(button('Live robotESP32 WebSocket telemetry'));await learning('Engineer');
  const ws=Socket.instance;
  const sample={type:'telemetry',timestamp_ms:10,angle_deg:1,target_deg:0,state:'DISARMED',fixture_phase:'READY',zero_deg:0,drive_enabled:false};
  const emit=async(data:object)=>act(async()=>{ws.emit(data);await new Promise(r=>setTimeout(r,160));});
  await emit(sample);
  const zero=button('Set current angle to 0°');
  assert.equal(button('Arm & Start').disabled,true);
  await click(zero);await click(button('Cancel'));
  const commands=()=>ws.sent.map(s=>JSON.parse(s)).filter(m=>m.type==='command');
  assert.equal(commands().length,0);
  await click(zero);await click(button('Confirm & send'));
  assert.equal(commands()[0].action,'zero');
  await emit({type:'ack',id:commands()[0].id,ok:true});
  await emit({...sample,timestamp_ms:20,state:'ARMED',fixture_phase:'VERIFY'});
  assert.equal(button('Set current angle to 0°').disabled,true);
  assert.equal(button('Stop trial').disabled,false);
  const stopped={...sample,timestamp_ms:30,state:'STOPPED',fixture_phase:'STOPPED',resettable:true,zero_deg:1.25};
  await emit(stopped);
  assert.equal(button('Reset trial').disabled,true);
  await emit({...stopped,timestamp_ms:40,reset_ready:true});
  await click(button('Reset trial'));await click(button('Cancel'));
  assert.equal(commands().length,1);
  await click(button('Reset trial'));await click(button('Confirm & send'));
  assert.equal(commands()[1].action,'reset');
  await emit({type:'ack',id:commands()[1].id,ok:true});
  await emit({...sample,timestamp_ms:50,fixture_phase:'WAIT',zero_deg:1.25});
  assert.match(document.querySelector('.fixture-info')!.textContent!,/1.25°/);
  assert.equal(button('Arm & Start').disabled,true);
  await emit({...stopped,timestamp_ms:60,resettable:false,reset_ready:true,angle_deg:74,accel_pitch:true,stop_reason:'tilt_6deg'});
  assert.match(document.querySelector('.fixture-info')!.textContent!,/tilt 6deg.*Accelerometer/);
  assert.doesNotMatch(document.querySelector('.fixture-info')!.textContent!,/Reset trial/);
});

test('combined trial waits for matching arm acknowledgement and stop cancels start',async t=>{
  const original=globalThis.WebSocket;
  class Socket {
    static OPEN=1;static instance:Socket;readyState=1;bufferedAmount=1;frames:string[]=[];sent:{id:number;action:string}[]=[];
    onmessage?:(event:{data:string})=>void;
    constructor(){Socket.instance=this;}
    send(s:string){const m=JSON.parse(s);this.frames.push(m.action??m.type);if(m.type==='command')this.sent.push(m);}
    close(){this.readyState=3;}
    emit(data:object){this.onmessage?.({data:JSON.stringify(data)});}
  }
  globalThis.WebSocket=Socket as unknown as typeof WebSocket;
  const provider=new WebSocketProvider('ws://fixture.test');
  t.after(()=>{provider.close();globalThis.WebSocket=original;});
  provider.connect(()=>{},()=>{});
  const ws=Socket.instance;
  const ready=()=>ws.emit({type:'telemetry',timestamp_ms:10,angle_deg:0,target_deg:0,state:'DISARMED',fixture_phase:'READY',zero_deg:0,drive_enabled:false});
  const ack=(id:number,ok=true)=>ws.emit({type:'ack',id,ok});
  ready();
  const first=provider.startTrial();
  ack(99);await Promise.resolve();assert.deepEqual(ws.sent.map(c=>c.action),['arm']);
  ack(1);await Promise.resolve();assert.equal(ws.sent[1].action,'start');ack(2);await first;
  assert.deepEqual(ws.frames,['fixture_heartbeat','fixture_heartbeat','arm','fixture_heartbeat','start']);
  ready();
  const second=provider.startTrial();
  const emergency=provider.command('estop');ack(3);ack(4);await emergency;
  await assert.rejects(second,/cancelled/);
  ready();
  const third=provider.startTrial();ack(5,false);await assert.rejects(third);
  assert.deepEqual(ws.sent.map(c=>c.action),['arm','start','arm','estop','arm']);
});

test('continuous DRIVE shows continuous status and stops when Stop trial is requested',async t=>{
  const original=globalThis.WebSocket;
  class Socket {
    static OPEN=1;static instance:Socket;readyState=1;bufferedAmount=1;frames:string[]=[];sent:{id:number;action:string}[]=[];
    onmessage?:(event:{data: string})=>void;
    constructor(){Socket.instance=this;}
    send(s:string){const m=JSON.parse(s);this.frames.push(m.action??m.type);if(m.type==='command')this.sent.push(m);}
    close(){this.readyState=3;}
    emit(data:object){this.onmessage?.({data:JSON.stringify(data)});}
  }
  globalThis.WebSocket=Socket as unknown as typeof WebSocket;
  const root=await mount();t.after(async()=>{await act(async()=>root.unmount());globalThis.WebSocket=original;});
  await learning('Engineer');await nav('Settings');await click(button('Live robotESP32 WebSocket telemetry'));await learning('Engineer');
  const ws=Socket.instance;
  const base={type:'telemetry',timestamp_ms:10,angle_deg:0,target_deg:0,zero_deg:0,drive_enabled:true};
  const emit=async(data:object)=>act(async()=>{ws.emit(data);await new Promise(r=>setTimeout(r,160));});
  await emit({...base,state:'DISARMED',fixture_phase:'READY'});
  assert.match(document.querySelector('.fixture-info')!.textContent!,/DRIVE · continuous/);
  await emit({...base,timestamp_ms:20,state:'BALANCING',fixture_phase:'ACTIVE'});
  assert.match(document.querySelector('.fixture-info')!.textContent!,/Continuous drive active\. Use Stop trial or Emergency stop/);
  const stop=button('Stop trial');assert.equal(stop.disabled,false);
  await click(stop);
  assert.equal(document.querySelector('[aria-labelledby="live-confirm-title"]'),null);
  assert.equal(ws.sent.at(-1)!.action,'stop');
  await emit({type:'ack',id:ws.sent.at(-1)!.id,ok:true});
  await emit({...base,timestamp_ms:30,state:'STOPPED',fixture_phase:'STOPPED',resettable:true,reset_ready:false,stop_reason:'tilt_limit'});
  assert.match(document.querySelector('.fixture-info')!.textContent!,/Stop reason · tilt limit/);
  assert.match(document.querySelector('.trial-status')!.textContent!,/Stop reason · tilt limit/);
  assert.ok(document.querySelector('.engineer-status button[aria-label="Emergency stop"]'));
  assert.equal(button('Reset trial').disabled,true);
  await emit({...base,timestamp_ms:40,state:'STOPPED',fixture_phase:'STOPPED',resettable:true,reset_ready:true,stop_reason:'tilt_limit'});
  assert.equal(button('Reset trial').disabled,false);
});

test('PID number inputs accept three-decimal live values and display them accurately',async t=>{
  const original=globalThis.WebSocket;
  class Socket {
    static OPEN=1;static instance:Socket;readyState=1;bufferedAmount=1;frames:string[]=[];sent:{id:number;action:string;parameters?:{kp:number;ki:number;kd:number}}[]=[];
    onmessage?:(event:{data: string})=>void;
    constructor(){Socket.instance=this;}
    send(s:string){const m=JSON.parse(s);this.frames.push(m.action??m.type);if(m.type==='command')this.sent.push(m);}
    close(){this.readyState=3;}
    emit(data:object){this.onmessage?.({data:JSON.stringify(data)});}
  }
  globalThis.WebSocket=Socket as unknown as typeof WebSocket;
  const root=await mount();t.after(async()=>{await act(async()=>root.unmount());globalThis.WebSocket=original;});
  await learning('Engineer');await nav('Settings');await click(button('Live robotESP32 WebSocket telemetry'));await learning('Engineer');await engineerTab('PID Studio');
  const ws=Socket.instance;
  await act(async()=>{ws.emit({type:'telemetry',timestamp_ms:10,angle_deg:0,target_deg:0,state:'DISARMED',fixture_phase:'READY',drive_enabled:true,zero_deg:0});await new Promise(r=>setTimeout(r,160));});
  assert.equal(document.getElementById('kp-number')!.getAttribute('step'),'any');
  await input('kp-number','12.345');await input('ki-number','9.999');await input('kd-number','0.08');
  await click(button('Apply parameters'));
  const dialog=document.querySelector('[aria-labelledby="live-confirm-title"]')!;
  await click(button('Confirm & send',dialog));
  const command=ws.sent.at(-1)!;
  assert.deepEqual(command.parameters,{kp:12.345,ki:9.999,kd:0.08});
  await act(async()=>{ws.emit({type:'ack',id:command.id,ok:true});await new Promise(r=>setTimeout(r,160));});
  const applied=document.querySelector('.pid-panel')!.textContent!;
  assert.match(applied,/Applied: 12.345/);assert.match(applied,/Applied: 9.999/);assert.match(applied,/Applied: 0.08/);
  await input('kp-number','0.0001');await click(button('Apply parameters'));
  await click(button('Confirm & send',document.querySelector('[aria-labelledby="live-confirm-title"]')!));
  assert.equal(ws.sent.length,1);
  assert.match(document.querySelector('.toast')!.textContent!,/up to three decimal places/);
});

test('Engineer PID Studio saves one release marker per manual recording and survives mode switches and CSV export',async t=>{
  t.mock.timers.enable({apis:['setInterval']});
  const root=await mount();t.after(async()=>{await act(async()=>root.unmount());});
  await learning('Engineer');await engineerTab('PID Studio');
  await act(async()=>t.mock.timers.tick(300));
  assert.ok(document.querySelector('.tuning-grid .pid-panel'));
  assert.match(document.querySelector('.tuning-grid .chart-panel')!.textContent!,/Live pitch/);
  assert.ok(document.querySelector('.engineer-status button[aria-label="Emergency stop"]'));
  await click(button('Record experiment'));
  await act(async()=>t.mock.timers.tick(300));
  await click(button('Mark release'));
  assert.equal(button('Release marked').disabled,true);
  await learning('Play');assert.ok(document.querySelector('.recording-float'));
  await learning('Learn');assert.ok(document.querySelector('.recording-float'));
  await act(async()=>t.mock.timers.tick(300));
  await learning('Engineer');assert.ok(document.querySelector('.recording-float'));
  assert.equal(button('Release marked').disabled,true);
  await click(button('Stop & review'));
  await click(button('Save experiment'));
  const [session]=JSON.parse(localStorage.getItem('balancelab.sessions.v1')!) as Session[];
  assert.ok(session.samples.some(sample=>sample.timestamp_ms===session.release_timestamp_ms));
  assert.ok(session.release_timestamp_ms!<session.samples.at(-1)!.timestamp_ms);
  const csvRows=telemetryCSV(session.samples,session.release_timestamp_ms).split('\n');
  const eventIndex=csvRows[0].split(',').indexOf('event');
  assert.equal(csvRows.slice(1).filter(r=>r.split(',')[eventIndex]==='release').length,1);
  await click(button('Record experiment'));
  assert.equal(button('Mark release').disabled,false);
});
