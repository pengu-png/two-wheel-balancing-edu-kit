import assert from 'node:assert/strict';
import test from 'node:test';
import { experiment, gains } from './lesson';

test('free pendulum ends at the fall boundary without commanding torque',()=>{
  const free=experiment(0);
  assert.equal(free.samples[0].angle_deg,8);
  assert.equal(free.samples.at(-1)?.state,'FALLEN');
  assert.equal(free.metrics.peak,40);
  assert.equal(free.metrics.duration,.24);
  assert.ok(free.samples.every(s=>s.motor_left_pct===0 && s.torque_nm===0));
});
test('all offered P gains give repeatable oscillations without sustained recovery',()=>{
  for(const k of gains){
    const run=experiment(k);
    assert.deepEqual(run,experiment(k));
    assert.equal(run.samples[0].angle_deg,8);
    assert.equal(run.metrics.duration,4);
    assert.ok(run.metrics.crossings>1);
    assert.equal(run.metrics.recovery,null);
    assert.equal(run.fallen,false);
  }
});
