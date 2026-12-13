import assert from 'node:assert/strict';
import test from 'node:test';
import { createRun, templates } from './studio';
import { experimentCSV, measure, outcome, report, sameConditions, type Experiment } from './experiments';

test('reports use measured samples and include reproducible controller inputs',()=>{
  const run = createRun(templates.PID);
  for (let i=0;i<60;i++) run.advance();
  const frame = run.snapshot();
  const entry:Experiment = {id:'a',name:'PID repeat',date:'2026-12-12T00:00:00.000Z',frame};
  assert.equal(outcome(frame),'Complete');
  assert.deepEqual(measure(frame.trial),measure(frame.reference));
  assert.ok(measure(frame.trial).recovery!==null);
  assert.equal(measure(frame.trial.slice(0,4)).recovery,null);
  assert.equal(experimentCSV(entry).split('\n').length,243);
  assert.match(report([entry]),/Initial lean 8°/);
  assert.ok(report([entry]).includes(frame.source));
  assert.match(report([{...entry,frame:{...frame,ms:500,trial:frame.trial.slice(0,11),reference:frame.reference.slice(0,11)}}]),/Stopped early/);
  assert.ok(!sameConditions(frame,{...frame,parameters:{...frame.parameters,voltage:10}}));
});
