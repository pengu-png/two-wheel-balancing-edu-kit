import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PID } from './types';
import { acceleration, defaults, drive, Pendulum } from './physics';
import { comparableTrials } from './education';
import type { PidSession } from './types';

test('upright equilibrium, gravity and signed drive reaction',()=>{
  const level = acceleration(defaults,0,0,0,0);
  assert.equal(level.angular,0);
  assert.equal(level.linear,0);
  assert.ok(acceleration(defaults,.1,0,0,0).angular>0);
  const driven = acceleration(defaults,0,0,0,.12);
  assert.ok(driven.linear>0 && driven.angular<0);
  assert.equal(acceleration(defaults,0,0,0,-.12).linear,-driven.linear);
});

test('zero gains fall and latch zero duty while default gains recover pitch with travel',()=>{
  const free = new Pendulum(), controlled = new Pendulum();
  for(let i=0;i<600;i++) {
    free.step({kp:0,ki:0,kd:0});
    controlled.step(DEFAULT_PID);
  }
  assert.ok(free.fallen);
  assert.equal(free.sample().motor_left_pct,0);
  assert.ok(Math.abs(controlled.pitch)<1 && controlled.position>.1);
});

test('drive saturates symmetrically and reduced voltage lowers available torque',()=>{
  const p = {...defaults,deadband:5};
  assert.equal(drive(4,p).torque,0);
  assert.equal(drive(200,p).duty,100);
  assert.equal(drive(-100,p).torque,-drive(100,p).torque);
  assert.ok(drive(100,p).voltage<p.voltage);
  assert.ok(drive(100,{...p,voltage:10}).torque<drive(100,p).torque);
  assert.throws(()=>new Pendulum({...p,radius:0}));
  assert.throws(()=>new Pendulum({...p,mass:NaN}));
});

test('seeded sensor imperfections repeat exactly after a fresh start',()=>{
  function run() {
    const plant=new Pendulum({...defaults,noise:.1,drift:.02},6);
    plant.push();
    const samples=[];
    for(let i=0;i<2400;i++){
      plant.step(DEFAULT_PID);
      if(i%10===0) samples.push(plant.sample());
    }
    return samples;
  }
  const trajectory=run();
  assert.deepEqual(run(),trajectory);
  assert.notEqual(trajectory[0].true_angle_deg,trajectory[0].angle_deg);
  assert.ok(trajectory.every(s=>Object.values(s).every(Number.isFinite)));
});

test('scores stay separated across legacy and changed physical models',()=>{
  const session:PidSession={id:'a',name:'a',date:'2026-12-12',mode:'SIMULATION',kind:'test',notes:'',
    pid:DEFAULT_PID,protocol:'push-v1',completed:true,model:'pendulum-v1',
    samples:Array.from({length:241},(_,i)=>({type:'telemetry',timestamp_ms:50*i,target_deg:0,angle_deg:i?0:12,state:'BALANCING',angular_velocity_dps:0}))};
  assert.ok(comparableTrials(session,{...session,id:'b'}));
  assert.ok(!comparableTrials(session,{...session,id:'b',model:undefined}));
  assert.ok(!comparableTrials(session,{...session,id:'b',model:'different'}));
});
