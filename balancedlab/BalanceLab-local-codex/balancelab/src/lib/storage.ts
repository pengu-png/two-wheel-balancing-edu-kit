import { observationEndLabels, sourceNames, type Session, type Telemetry } from './types';
const KEY = 'balancelab.sessions.v1';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export function validSample(value: unknown): value is Telemetry {
  if (!object(value) || value.type !== 'telemetry' || !finite(value.timestamp_ms) || value.timestamp_ms < 0 || !finite(value.angle_deg) || !finite(value.target_deg)) return false;
  if (!['angular_velocity_dps', 'motor_left_pct', 'motor_right_pct', 'battery_voltage', 'control_hz', 'wheel_rad', 'position_m', 'speed_mps', 'true_angle_deg', 'torque_nm'].every(key => value[key] === undefined || finite(value[key]))) return false;
  if (value.virtual !== undefined) {
    const v = value.virtual;
    if (!object(v) || typeof v.scenario !== 'string' || !Number.isSafeInteger(v.sequence)
      || !Number.isSafeInteger(v.observers) || ![v.left,v.right].every(n => n === null || Number.isSafeInteger(n))) return false;
  }
  return value.state === undefined || ['BALANCING', 'ARMED', 'DISARMED', 'STOPPED', 'FALLEN', 'ESTOP'].includes(String(value.state));
}
function validSession(value: unknown): value is Session {
  if (!object(value) || !['id', 'name', 'date', 'mode', 'notes', 'kind'].every(key => typeof value[key] === 'string') || !value.id || !Number.isFinite(Date.parse(value.date as string))) return false;
  if (!Array.isArray(value.samples) || !value.samples.every(validSample)) return false;
  if (value.recordingType === 'bench-observation') {
    return (value.mode === 'LIVE' || value.mode === 'VIRTUAL') && value.pid === null && value.samples.length >= 1
      && value.protocol === undefined && value.completed === undefined && value.prediction === undefined
      && typeof value.endpointOrigin === 'string' && validEndpointOrigin(value.endpointOrigin)
      && typeof value.endedBy === 'string' && Object.hasOwn(observationEndLabels, value.endedBy);
  }
  if (value.model !== undefined && typeof value.model !== 'string') return false;
  if (value.recordingType !== undefined) return false;
  if (!object(value.pid) || !['kp', 'ki', 'kd'].every(key => finite(value.pid && (value.pid as Record<string, unknown>)[key]))) return false;
  return value.samples.length >= 2
    && (value.protocol === undefined || value.protocol === 'push-v1')
    && (value.completed === undefined || typeof value.completed === 'boolean')
    && (value.prediction === undefined || typeof value.prediction === 'string');
}
function validEndpointOrigin(origin: string) {
  try {
    const url = new URL(origin);
    return (url.protocol === 'ws:' || url.protocol === 'wss:') && url.origin === origin;
  } catch { return false; }
}
export type SessionLoad = { sessions: Session[]; issue: string | null; raw: string | null };
export function loadSessions(): SessionLoad {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    const data: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(data)) throw new Error('Invalid session collection.');
    const ids = new Set<string>();
    const sessions = data.filter((entry): entry is Session => {
      if (!validSession(entry) || ids.has(entry.id)) return false;
      ids.add(entry.id); return true;
    });
    return { sessions, raw, issue: sessions.length === data.length ? null : 'Some saved recordings are unreadable. Original browser data is preserved; saving and deleting are blocked. Export a backup and pending recordings before repairing browser storage.' };
  } catch {
    return { sessions: [], raw, issue: 'Saved recordings could not be read. Original browser data is preserved; saving and deleting are blocked. Export available data before repairing browser storage.' };
  }
}
export function readSessions(): Session[] { return loadSessions().sessions; }
export function storeSessions(sessions: Session[]) {
  if (loadSessions().issue) throw new Error('Unreadable recordings must be recovered before browser storage can be updated.');
  localStorage.setItem(KEY, JSON.stringify(sessions));
}
export function metrics(samples: Telemetry[]) {
  const errors = samples.map(s => s.angle_deg - s.target_deg).filter(Number.isFinite);
  return { max: errors.length ? Math.max(...errors.map(Math.abs)) : null, rmse: errors.length ? Math.sqrt(errors.reduce((sum, e) => sum + e * e, 0) / errors.length) : null };
}
export function download(name: string, content: string, type = 'text/plain') { const url = URL.createObjectURL(new Blob([content], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
export function exportCSV(session: Session) {
  const fields: Exclude<keyof Telemetry,'virtual'>[] = ['timestamp_ms','angle_deg','target_deg','angular_velocity_dps','motor_left_pct','motor_right_pct','battery_voltage','control_hz','state'];
  const virtual = session.mode === 'VIRTUAL';
  if (session.samples.some(s=>s.position_m !== undefined)) fields.push('wheel_rad','position_m','speed_mps','torque_nm','true_angle_deg');
  const header = virtual ? [...fields,'source','left_ticks','right_ticks','sequence'] : fields;
  const rows = session.samples.map(s => {
    const cells: (string | number)[] = fields.map(f => s[f] ?? '');
    if (virtual) cells.push('VIRTUAL', s.virtual?.left ?? '', s.virtual?.right ?? '', s.virtual?.sequence ?? '');
    return cells.join(',');
  });
  download(`${session.mode === 'VIRTUAL' ? 'virtual-' : ''}${session.name.replace(/[^a-z0-9]/gi, '-')}.csv`, header.join(',') + '\n' + rows.join('\n'), 'text/csv');
}

export function exportObservationSummary(session: Extract<Session, { recordingType: 'bench-observation' }>) {
  const first = session.samples[0].timestamp_ms;
  const last = session.samples.at(-1)!.timestamp_ms;
  const summary = [
    session.name, session.date, `Source: ${sourceNames[session.mode]}`, `Endpoint origin: ${session.endpointOrigin}`,
    'PID: Unknown', `Ended: ${observationEndLabels[session.endedBy]}`, `Samples: ${session.samples.length}`,
    `First device timestamp (ms): ${first}`, `Last device timestamp (ms): ${last}`, `Notes: ${session.notes}`,
  ];
  download(`${session.mode === 'VIRTUAL' ? 'virtual-' : ''}${session.name.replace(/[^a-z0-9]/gi, '-')}-summary.txt`, summary.join('\n'));
}
