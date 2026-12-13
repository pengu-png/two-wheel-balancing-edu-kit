import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTelemetry, SimulationProvider, WebSocketProvider } from './providers';
import { metrics } from './storage';
import type { Telemetry } from './types';

test('telemetry parser rejects incomplete and nonfinite data', () => {
  assert.equal(parseTelemetry({ type:'telemetry', angle_deg:3 }),null);
  assert.equal(parseTelemetry({ type:'telemetry',timestamp_ms:0,angle_deg:Infinity,target_deg:0 }),null);
  const parsed = parseTelemetry({ type:'telemetry',timestamp_ms:5,angle_deg:2,target_deg:0,battery_voltage:NaN,state:'made-up' });
  assert.ok(parsed); assert.equal(parsed.battery_voltage,undefined); assert.equal(parsed.control_hz,undefined); assert.equal(parsed.state,undefined);
});
test('error metrics use measured angle minus target; empty data has no metrics', () => {
  const result = metrics([{ angle_deg:4,target_deg:1 },{ angle_deg:-3,target_deg:1 }] as Telemetry[]);
  assert.equal(result.max,4); assert.equal(result.rmse,Math.sqrt(12.5));
  assert.deepEqual(metrics([]),{ max:null,rmse:null });
});
test('simulation settles from a disturbance and publishes consistent telemetry', async t => {
  t.mock.timers.enable({ apis:['setInterval'] });
  const provider = new SimulationProvider(); const samples: Telemetry[] = [];
  provider.connect(d => samples.push(d),() => {}); t.after(() => provider.close());
  for(let i=0;i<300;i++) t.mock.timers.tick(50);
  assert.equal(samples.length,300); assert.ok(Math.abs(samples.at(-1)!.angle_deg)<1);
  assert.ok(samples.every(s => Number.isFinite(s.angle_deg) && s.motor_left_pct===s.motor_right_pct && s.control_hz===200));
  const before = samples.at(-1)!.angle_deg; await provider.command('disturb'); t.mock.timers.tick(50);
  assert.ok(samples.at(-1)!.angle_deg>before+6);
});
test('emergency stop requires reset and rearm before control starts', async t => {
  t.mock.timers.enable({ apis:['setInterval'] });
  const provider = new SimulationProvider(); let current: Telemetry | undefined;
  provider.connect(d => current=d,() => {}); t.after(() => provider.close());
  await provider.command('estop'); t.mock.timers.tick(50); assert.equal(current?.state,'ESTOP'); assert.equal(current?.motor_left_pct,0);
  await assert.rejects(provider.command('start')); await assert.rejects(provider.command('arm')); 
  await provider.command('reset'); await provider.command('arm'); await provider.command('start'); t.mock.timers.tick(50); assert.equal(current?.state,'BALANCING');
});
test('changing PID changes simulated dynamics', async t => {
  t.mock.timers.enable({ apis:['setInterval'] });
  const a=new SimulationProvider(), b=new SimulationProvider(); let angleA=0,angleB=0;
  a.connect(d=>angleA=d.angle_deg,()=>{}); b.connect(d=>angleB=d.angle_deg,()=>{});
  t.after(()=>{a.close();b.close();}); await b.command('pid',{kp:10,ki:0,kd:0});
  for(let i=0;i<80;i++) t.mock.timers.tick(50);
  assert.ok(Math.abs(angleA-angleB)>0.5);
});
test('live adapter requires explicit firmware ack and detects stale telemetry', async t => {
  t.mock.timers.enable({ apis:['Date','setInterval','setTimeout'] });
  const original=globalThis.WebSocket;
  class FakeSocket {
    static OPEN=1; static instance: FakeSocket; readyState=1;
    onopen?:()=>void; onmessage?: (event:{data:string})=>void; onclose?:()=>void; onerror?:()=>void; sent='';
    constructor(_url:string) { FakeSocket.instance=this; }
    send(data:string) { this.sent=data; } close() { this.readyState=3; }
  }
  globalThis.WebSocket=FakeSocket as unknown as typeof WebSocket;
  const provider=new WebSocketProvider('wss://robot.test/ws'); let status=''; let received:Telemetry | null=null;
  const events: string[] = [];
  t.after(()=>{provider.close();globalThis.WebSocket=original;});
  provider.connect(d=>{ received=d; events.push('sample'); },s=>{ status=s; events.push(s); }); const ws=FakeSocket.instance; ws.onopen?.(); assert.equal(status,'Stale');
  ws.onmessage?.({data:JSON.stringify({type:'telemetry',timestamp_ms:50,angle_deg:1,target_deg:0})});
  assert.equal(status,'Connected'); assert.equal((received as Telemetry | null)?.battery_voltage,undefined);
  let applied=false; const pending=provider.command('pid',{kp:3,ki:0,kd:1}).then(()=>applied=true);
  await Promise.resolve(); assert.equal(applied,false);
  const id=JSON.parse(ws.sent).id; ws.onmessage?.({data:JSON.stringify({type:'ack',id,ok:true})}); await pending; assert.equal(applied,true);
  const failed=assert.rejects(provider.command('arm'),/acknowledgement/); t.mock.timers.tick(4001); await failed;
  assert.equal(status,'Stale');
  // A resumed packet can arrive before the freshness timer gets another turn.
  t.mock.timers.setTime(Date.now() + 2500);
  events.length = 0;
  ws.onmessage?.({data:JSON.stringify({type:'telemetry',timestamp_ms:5000,angle_deg:1,target_deg:0})});
  assert.deepEqual(events, ['Stale', 'Connected', 'sample']);
  ws.onclose?.(); assert.equal(status,'Disconnected');
});

test('live acknowledgements match IDs, reject errors and cannot revive timed-out commands', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'] });
  const original = globalThis.WebSocket;
  class Socket {
    static OPEN = 1; static instance: Socket; readyState = 1;
    onopen?: () => void; onmessage?: (event: { data: string }) => void; onclose?: () => void; onerror?: () => void;
    sent: string[] = [];
    constructor(_url: string) { Socket.instance = this; }
    send(data: string) { this.sent.push(data); }
    close() { this.readyState = 3; }
  }
  globalThis.WebSocket = Socket as unknown as typeof WebSocket;
  const provider = new WebSocketProvider('wss://mock.test/ws');
  t.after(() => { provider.close(); globalThis.WebSocket = original; });
  provider.connect(() => {}, () => {});
  const socket = Socket.instance;
  const message = (value: unknown) => socket.onmessage?.({ data: JSON.stringify(value) });
  socket.onopen?.();
  message({ type: 'telemetry', timestamp_ms: 0, angle_deg: 0, target_deg: 0 });
  let resolved = false;
  const first = provider.command('arm').then(() => { resolved = true; });
  const id = JSON.parse(socket.sent[0]).id;
  message({ type: 'ack', id: id + 1, ok: true });
  await Promise.resolve();
  assert.equal(resolved, false);
  message({ type: 'ack', id, ok: true });
  await first;
  const rejected = assert.rejects(provider.command('start'), /unsafe/);
  message({ type: 'ack', id: JSON.parse(socket.sent.at(-1)!).id, ok: false, error: 'unsafe' });
  await rejected;
  const timeout = assert.rejects(provider.command('pid', { kp: 32, ki: 0.8, kd: 4.2 }), /acknowledgement/);
  const expired = JSON.parse(socket.sent.at(-1)!).id;
  t.mock.timers.tick(4001);
  await timeout;
  message({ type: 'ack', id: expired, ok: true });
  await assert.rejects(provider.command('arm'), /Fresh telemetry/);
  const emergency = assert.rejects(provider.command('estop'), /Connection closed/);
  socket.onclose?.();
  await emergency;
});
