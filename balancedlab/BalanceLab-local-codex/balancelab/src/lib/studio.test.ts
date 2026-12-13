import test from 'node:test';
import assert from 'node:assert/strict';
import { compileLaw } from './controlLaw';
import { createRun, templates } from './studio';

test('restricted expressions support grouped arithmetic and finite state only',()=>{
  const state = {pitch:2,rate:3,speed:1,position:0,integral:2,time:0};
  assert.equal(compileLaw('-(pitch + rate)*2 + integral / 2')(state),-9);
  for (const input of ['', 'fetch()', 'pitch.foo','(1','1 2','3+','pitch = 2','1+'.repeat(50)+'1','0'.repeat(513)])
    assert.throws(()=>compileLaw(input));
  assert.throws(()=>compileLaw('rate')({...state,rate:NaN}));
  assert.throws(()=>compileLaw('speed*2')({...state,speed:Number.MAX_VALUE}));
  const broken = createRun('1/time');
  assert.throws(()=>broken.advance(),/Division by zero/);
  assert.throws(()=>broken.advance(),/Restart/);
});

test('PID matches baseline exactly, repeated runs have a fixed budget and timed push',()=>{
  function run(){
    const trial = createRun(templates.PID);
    for(let i=0;i<65;i++) trial.advance();
    return trial.snapshot();
  }
  const a = run();
  assert.equal(a.ms,6000);
  assert.equal(a.trial.length,121);
  assert.deepEqual(a.trial,a.reference);
  assert.deepEqual(a,run());
  assert.ok(a.trial[41].angle_deg-a.trial[40].angle_deg>6);
});

test('falls end both traces together and high requests saturate',()=>{
  const trial=createRun('1000');
  for(let i=0;i<60;i++) trial.advance();
  const result=trial.snapshot();
  assert.ok(result.limited>0 && result.fallen && result.ms<6000);
  assert.equal(result.trial.length,result.reference.length);
  assert.ok(result.trial.every(s=>Math.abs(s.motor_left_pct!)<=100));
});
