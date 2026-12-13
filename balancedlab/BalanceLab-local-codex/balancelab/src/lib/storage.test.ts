import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { loadSessions, storeSessions } from './storage';
import type { BenchObservation, PidSession } from './types';

function mockStorage(t: TestContext, value: unknown) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value });
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'localStorage', previous); else Reflect.deleteProperty(globalThis, 'localStorage'); });
}
const session: PidSession = { id: 'old', name: 'Legacy recording', date: '2026-11-17T00:00:00Z', mode: 'SIMULATION', pid: { kp: 32, ki: 0.8, kd: 4.2 }, kind: 'Custom tuning', notes: '', samples: [0, 50].map(timestamp_ms => ({ type: 'telemetry', timestamp_ms, angle_deg: 1, target_deg: 0 })) };

test('legacy sessions load without educational metadata', t => {
  let raw: string | null = JSON.stringify([session]);
  mockStorage(t, { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; } });
  assert.deepEqual(loadSessions().sessions, [session]);
  assert.equal(loadSessions().issue, null);
  storeSessions([session, { ...session, id: 'new' }]);
  assert.equal(JSON.parse(raw!).length, 2);
});

test('invalid, null and duplicate recordings are reported and never overwritten', t => {
  let raw = '';
  mockStorage(t, { getItem: () => raw, setItem: () => { throw new Error('must not write'); } });
  for (const data of ['{broken', 'null', JSON.stringify([session, null]), JSON.stringify([session, session]), JSON.stringify([{ ...session, pid: null }]), JSON.stringify([{ ...session, samples: [] }]), JSON.stringify([{ ...session, samples: [{ ...session.samples[0], angle_deg: '1' }, session.samples[1]] }])]) {
    raw = data;
    const loaded = loadSessions();
    assert.ok(loaded.issue);
    assert.equal(loaded.raw, data);
    assert.throws(() => storeSessions(loaded.sessions), /recovered/);
    assert.equal(raw, data);
  }
});

test('unavailable storage is reported and quota failures propagate', t => {
  mockStorage(t, { getItem: () => { throw new Error('denied'); } });
  assert.ok(loadSessions().issue);
  assert.equal(loadSessions().raw, null);
  mockStorage(t, { getItem: () => null, setItem: () => { throw new Error('quota'); } });
  assert.throws(() => storeSessions([session]), /quota/);
});

test('observations preserve unknown PID and source metadata alongside legacy PID sessions', t => {
  let raw = JSON.stringify([session]);
  mockStorage(t, { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; } });
  const observation: BenchObservation = {
    date: session.date, kind: 'Bench observation', notes: '', id: 'observation',
    name: 'Bench observation', mode: 'LIVE', recordingType: 'bench-observation',
    pid: null, endpointOrigin: 'ws://192.168.4.1:81', endedBy: 'stale', samples: session.samples.slice(0, 1),
  };
  storeSessions([session, observation]);
  assert.deepEqual(loadSessions().sessions, [session, observation]);
  assert.equal(loadSessions().issue, null);
  for (const invalid of [
    { ...observation, mode: 'MOCK' },
    { ...observation, pid: session.pid },
    { ...observation, endpointOrigin: 'ws://robot.local/ws?token=ignored' },
    { ...observation, endedBy: 'unexpected' },
    { ...observation, protocol: 'push-v1' },
    { ...observation, samples: [] },
  ]) {
    raw = JSON.stringify([session, invalid]);
    assert.deepEqual(loadSessions().sessions, [session]);
    assert.ok(loadSessions().issue);
  }
});
