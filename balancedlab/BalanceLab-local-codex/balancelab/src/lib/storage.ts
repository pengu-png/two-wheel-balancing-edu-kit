import type { Session, Telemetry } from './types';
const KEY = 'balancelab.sessions.v1';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
function validSample(value: unknown): value is Telemetry {
  if (!object(value) || value.type !== 'telemetry' || !finite(value.timestamp_ms) || value.timestamp_ms < 0 || !finite(value.angle_deg) || !finite(value.target_deg)) return false;
  if (!['angular_velocity_dps', 'motor_left_pct', 'motor_right_pct', 'battery_voltage', 'control_hz'].every(key => value[key] === undefined || finite(value[key]))) return false;
  return value.state === undefined || ['BALANCING', 'ARMED', 'DISARMED', 'STOPPED', 'FALLEN', 'ESTOP'].includes(String(value.state));
}
function validSession(value: unknown): value is Session {
  if (!object(value) || !['id', 'name', 'date', 'mode', 'notes', 'kind'].every(key => typeof value[key] === 'string') || !value.id || !Number.isFinite(Date.parse(value.date as string))) return false;
  if (!object(value.pid) || !['kp', 'ki', 'kd'].every(key => finite(value.pid && (value.pid as Record<string, unknown>)[key]))) return false;
  return Array.isArray(value.samples) && value.samples.length >= 2 && value.samples.every(validSample)
    && (value.protocol === undefined || value.protocol === 'push-v1')
    && (value.completed === undefined || typeof value.completed === 'boolean')
    && (value.prediction === undefined || typeof value.prediction === 'string');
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
export function telemetryCSV(samples: readonly Telemetry[], releaseTimestamp?: number) {
  const fields: (keyof Telemetry)[] = [
    'timestamp_ms','angle_deg','target_deg','angular_velocity_dps','motor_left_pct','motor_right_pct',
    'battery_voltage','control_hz','state','fixture_phase','drive_enabled','zero_deg','stop_reason',
    'accel_pitch','resettable','reset_ready','pid_request_pct','applied_us','left_ticks','right_ticks','errL','errR','imu_only',
  ];
  const cell = (value: Telemetry[keyof Telemetry]) => {
    if (value == null) return '';
    if (typeof value !== 'string') return String(value);
    const safe = /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  return [[...fields,'event'].join(','), ...samples.map(sample => [...fields.map(field => cell(sample[field])),
    sample.timestamp_ms === releaseTimestamp ? 'release' : ''].join(','))].join('\n');
}
export function exportCSV(session: Session) {
  download(`${session.name.replace(/[^a-z0-9]/gi, '-')}.csv`, telemetryCSV(session.samples, session.release_timestamp_ms), 'text/csv');
}
