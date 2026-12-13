import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useRecording, MAX_RECORDING_SAMPLES } from '../src/lib/useRecording';
import { useRobotCommands } from '../src/lib/useRobotCommands';
import { DEFAULT_PID, DEFAULT_RANGES, type Telemetry } from '../src/lib/types';

test('recording captures every sample, caps at 12000 and retains pending data', async t => {
  let state!: ReturnType<typeof useRecording>;
  function Harness() { state = useRecording(0, () => {}); return null; }
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById('root')!);
  await act(async () => root.render(<Harness />));
  t.after(async () => { await act(async () => root.unmount()); });
  await act(async () => { state.begin({ pid: DEFAULT_PID, mode: 'SIMULATION', kind: 'Cap' }); });
  await act(async () => { for (let i = 0; i < MAX_RECORDING_SAMPLES + 5; i++) state.onSample({ type: 'telemetry', timestamp_ms: i * 10, angle_deg: i, target_deg: 0 }); });
  assert.equal(state.recording, false);
  assert.equal(state.pending?.samples.length, MAX_RECORDING_SAMPLES);
  assert.equal(state.pending?.samples.at(-1)?.timestamp_ms, 119990);
  assert.equal(state.begin({ pid: DEFAULT_PID, mode: 'SIMULATION', kind: 'Blocked' }), false);
});

test('stale live data stops recording and challenge interruption cannot complete', async t => {
  let state!: ReturnType<typeof useRecording>;
  function Harness() { state = useRecording(0, () => {}); return null; }
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById('root')!);
  await act(async () => root.render(<Harness />));
  t.after(async () => { await act(async () => root.unmount()); });
  await act(async () => { state.begin({ recordingType: 'bench-observation', pid: null, mode: 'LIVE', kind: 'Live', endpointOrigin: 'ws://192.168.4.1:81' }); });
  await act(async () => { for (const timestamp_ms of [0, 50]) state.onSample({ type: 'telemetry', timestamp_ms, angle_deg: 0, target_deg: 0 }); });
  await act(async () => { state.onConnection('Stale'); });
  assert.equal(state.recording, false);
  assert.equal(state.pending?.samples.length, 2);
  assert.equal(state.pending?.recordingType === 'bench-observation' && state.pending.endedBy, 'stale');
  await act(async () => state.setPending(null));
  await act(async () => { state.begin({ pid: DEFAULT_PID, mode: 'SIMULATION', kind: 'Trial', protocol: 'push-v1' }); });
  await act(async () => { for (const timestamp_ms of [0, 50]) state.onSample({ type: 'telemetry', timestamp_ms, angle_deg: 0, target_deg: 0 }); state.interruptTrial(); });
  assert.equal(state.pending?.completed, false);
  assert.equal(state.pending?.protocol, undefined);
});

test('command confirmation waits for ack, prevents duplicates and cancels on emergency', async t => {
  let state!: ReturnType<typeof useRobotCommands>;
  const sent: string[] = [];
  let ack!: () => void;
  let interrupted = 0;
  function Harness() {
    state = useRobotCommands({ mode: 'LIVE', ranges: DEFAULT_RANGES, command: async action => { sent.push(action); await new Promise<void>(resolve => { ack = resolve; }); }, isRecording: () => false, isTrial: () => false, interruptTrial: () => { interrupted++; }, notify: () => {} });
    return null;
  }
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById('root')!);
  await act(async () => root.render(<Harness />));
  t.after(async () => { await act(async () => root.unmount()); });
  let result!: Promise<boolean>;
  await act(async () => { result = state.act('pid', DEFAULT_PID); });
  assert.deepEqual(sent, []);
  let confirmed!: Promise<void>;
  await act(async () => { confirmed = state.confirm(); });
  assert.equal(state.busy, true);
  assert.equal(await state.act('arm'), false);
  await act(async () => { ack(); await confirmed; });
  assert.equal(await result, true);
  assert.equal(state.busy, false);
  await act(async () => { result = state.act('arm'); });
  let emergency!: Promise<boolean>;
  await act(async () => { emergency = state.act('estop'); });
  assert.equal(await result, false);
  assert.equal(state.confirmation, null);
  assert.equal(interrupted, 1);
  await act(async () => { ack(); await emergency; });
  assert.deepEqual(sent, ['pid', 'estop']);
});

test('invalid gains and trial commands are blocked; failed safety requests still interrupt', async t => {
  let state!: ReturnType<typeof useRobotCommands>;
  let recording = false, trial = false, interruptions = 0;
  const sent: string[] = [];
  function Harness() {
    state = useRobotCommands({ mode: 'SIMULATION', ranges: DEFAULT_RANGES,
      command: async action => { sent.push(action); throw new Error('no ack'); },
      isRecording: () => recording, isTrial: () => trial,
      interruptTrial: () => { interruptions++; trial = false; }, notify: () => {} });
    return null;
  }
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById('root')!);
  await act(async () => root.render(<Harness />));
  t.after(async () => { await act(async () => root.unmount()); });
  assert.equal(await state.act('pid', { ...DEFAULT_PID, kp: NaN }), false);
  recording = true;
  assert.equal(await state.act('pid', DEFAULT_PID), false);
  trial = true;
  assert.equal(await state.act('reset'), false);
  assert.deepEqual(sent, []);
  await act(async () => { assert.equal(await state.act('estop'), false); });
  assert.equal(interruptions, 1);
  assert.deepEqual(sent, ['estop']);
  assert.equal(state.busy, false);
});

test('emergency stop cancels challenge setup before later commands or recording', async t => {
  let state!: ReturnType<typeof useRobotCommands>;
  let release!: () => void, started = false;
  const sent: string[] = [];
  function Harness() {
    state = useRobotCommands({ mode: 'SIMULATION', ranges: DEFAULT_RANGES,
      command: async action => { sent.push(action); if (action === 'reset') await new Promise<void>(resolve => { release = resolve; }); },
      isRecording: () => false, isTrial: () => false, interruptTrial: () => {}, notify: () => {} });
    return null;
  }
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById('root')!);
  await act(async () => root.render(<Harness />));
  t.after(async () => { await act(async () => root.unmount()); });
  let setup!: Promise<boolean>;
  await act(async () => { setup = state.runSequence(['reset', 'arm', 'start', 'disturb'], () => { started = true; }); });
  await act(async () => { await state.act('estop'); });
  assert.equal(state.busy, true);
  await act(async () => { release(); await setup; });
  assert.deepEqual(sent, ['reset', 'estop']);
  assert.equal(started, false);
  assert.equal(state.busy, false);
});

test('a device timestamp reset preserves the partial observation and excludes reset frames', async t => {
  let state!: ReturnType<typeof useRecording>;
  function Harness() { state = useRecording(0, () => {}); return null; }
  document.body.innerHTML = '<div id="root"></div>';
  const root = createRoot(document.getElementById('root')!);
  await act(async () => root.render(<Harness />));
  t.after(async () => { await act(async () => root.unmount()); });
  const sample: Telemetry = { type: 'telemetry', timestamp_ms: 5100, angle_deg: 2, target_deg: 0 };
  await act(async () => {
    state.begin({ recordingType: 'bench-observation', pid: null, mode: 'LIVE', kind: 'Live', endpointOrigin: 'ws://192.168.4.1:81' });
    state.onSample(sample);
    state.onSample({ ...sample, timestamp_ms: 0 });
    state.onSample({ ...sample, timestamp_ms: 100 });
  });
  assert.equal(state.recording, false);
  assert.equal(state.pending?.recordingType === 'bench-observation' && state.pending.endedBy, 'timestamp-reset');
  assert.deepEqual(state.pending?.samples, [sample]);
});
