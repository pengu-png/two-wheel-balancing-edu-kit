import type { Session, Telemetry } from './types';
const KEY = 'balancelab.sessions.v1';
export function readSessions(): Session[] { try { const data = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(data) ? data.filter(s => s.id && Array.isArray(s.samples)) : []; } catch { return []; } }
export function storeSessions(sessions: Session[]) { localStorage.setItem(KEY, JSON.stringify(sessions)); }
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
