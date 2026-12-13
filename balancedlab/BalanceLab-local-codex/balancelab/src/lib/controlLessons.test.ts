import test from 'node:test';
import assert from 'node:assert/strict';
import { lessons, meetsGoal, simulateLesson, topics } from './controlLessons';

test('each lesson has a reproducible achievable goal and a failing reference',()=>{
  for(const topic of topics) {
    const base = simulateLesson(topic,lessons[topic].initial);
    assert.equal(meetsGoal(topic,base,base),false);
    const gains = {kp:32,ki:topic==='damping'?0:8,kd:4};
    const result = simulateLesson(topic,gains);
    assert.deepEqual(result,simulateLesson(topic,gains));
    assert.ok(meetsGoal(topic,base,result));
    assert.ok(!meetsGoal(topic,base,{...result,fallen:true}));
  }
});
