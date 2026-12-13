import { Pendulum, defaults, type Parameters } from './physics';
import { DEFAULT_PID, type PID, type Telemetry, type Command, type Connection, type RobotState } from './types';

export interface DataProvider {
  connect(onData: (data: Telemetry) => void, onStatus: (status: Connection) => void): void;
  command(action: Command, payload?: PID): Promise<void>;
  close(): void;
}
const TELEMETRY_TIMEOUT_MS = 2000;

export class SimulationProvider implements DataProvider {
  private timer?: ReturnType<typeof setInterval>;
  private pid = { ...DEFAULT_PID };
  private plant = new Pendulum();
  private state: RobotState = 'BALANCING';
  private time = 0;
  private out?: (data: Telemetry) => void;

  connect(onData: (data: Telemetry) => void, onStatus: (status: Connection) => void) {
    this.out = onData; onStatus('Connected');
    this.timer = setInterval(() => this.tick(), 50);
  }
  configure(parameters:Parameters = defaults) {
    this.plant = new Pendulum(parameters, this.state === 'BALANCING' ? 8 : 0);
  }
  private tick() {
    if (this.state === 'BALANCING') {
      for (let i=0;i<10;i++) this.plant.step(this.pid);
      if (this.plant.fallen) this.state = 'FALLEN';
    }
    this.time += 50;
    this.out?.({ type:'telemetry', timestamp_ms:this.time, target_deg:0, control_hz:200,
      state:this.state, ...this.plant.sample(this.state === 'BALANCING') });
  }
  async command(action: Command, payload?: PID) {
    if ((this.state === 'ESTOP' || this.state === 'FALLEN') && ['arm','start','stop','disarm'].includes(action)) throw new Error('Reset the controller before rearming.');
    if (action === 'pid' && payload) this.pid = { ...payload };
    if (action === 'arm' || action === 'reset') {
      this.state = action === 'arm' ? 'ARMED' : 'DISARMED';
      this.plant = new Pendulum(this.plant.parameters,0);
    }
    if (action === 'disarm') this.state = 'DISARMED';
    if (action === 'start') {
      if (this.state !== 'ARMED') throw new Error('Arm the robot before starting control.');
      this.state = 'BALANCING';
      this.plant = new Pendulum(this.plant.parameters,6);
    }
    if (action === 'stop') this.state = 'STOPPED';
    if (action === 'estop') this.state = 'ESTOP';
    if (action === 'disturb') {
      if (this.state !== 'BALANCING') throw new Error('Start the control loop first.');
      this.plant.push();
    }
  }
  close() { clearInterval(this.timer); }
}

export function parseTelemetry(input: unknown): Telemetry | null {
  if (!input || typeof input !== 'object') return null;
  const d = input as Record<string, unknown>;
  if (d.type !== 'telemetry' || !['timestamp_ms', 'angle_deg', 'target_deg'].every(k => typeof d[k] === 'number' && Number.isFinite(d[k])) || (d.timestamp_ms as number) < 0) return null;
  const out: Telemetry = { type: 'telemetry', timestamp_ms: d.timestamp_ms as number, angle_deg: d.angle_deg as number, target_deg: d.target_deg as number };
  for (const key of ['angular_velocity_dps', 'motor_left_pct', 'motor_right_pct', 'battery_voltage', 'control_hz'] as const) if (typeof d[key] === 'number' && Number.isFinite(d[key])) out[key] = d[key] as number;
  if (['BALANCING', 'ARMED', 'DISARMED', 'STOPPED', 'FALLEN', 'ESTOP'].includes(String(d.state))) out.state = d.state as RobotState;
  return out;
}

// Firmware contract: commands carry an id; return {type:'ack', id, ok:true} only after applying.
export class WebSocketProvider implements DataProvider {
  private ws?: WebSocket; private freshness?: ReturnType<typeof setInterval>; private last: number | null = null; private sequence = 0;
  private pending = new Map<number, { resolve: () => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  constructor(private url: string, private virtual = false) {}
  connect(onData: (data: Telemetry) => void, onStatus: (status: Connection) => void) {
    onStatus('Connecting');
    try {
      this.ws = new WebSocket(this.url);
      this.ws.onopen = () => { onStatus('Stale'); this.last = null; };
      this.ws.onmessage = event => {
        try {
          const message = JSON.parse(event.data);
          if (message.type === 'ack') {
            const p = this.pending.get(message.id);
            if (p) { clearTimeout(p.timer); this.pending.delete(message.id); if (message.ok === true) p.resolve(); else p.reject(new Error(String(message.error || 'Firmware rejected the command.'))); }
          }
          // Never accept emulator frames as physical evidence or vice versa.
          if (this.virtual !== ('virtual' in message)) return;
          const data = parseTelemetry(message);
          if (data && this.virtual) {
            const v = message.virtual;
            if (!v || typeof v.scenario !== 'string' || !Number.isSafeInteger(v.sequence)
              || !Number.isSafeInteger(v.observers) || ![v.left,v.right].every(n => n === null || Number.isSafeInteger(n))) return;
            if (v.scenario === 'physics') {
              for (const key of ['wheel_rad','position_m','speed_mps','torque_nm','true_angle_deg'] as const) {
                if (Number.isFinite(message[key])) data[key] = message[key];
              }
            }
            data.virtual = { scenario:v.scenario, sequence:v.sequence, observers:v.observers, left:v.left, right:v.right };
          }
          if (data) {
            const receivedAt = Date.now();
            if (this.last !== null && receivedAt - this.last > TELEMETRY_TIMEOUT_MS) onStatus('Stale');
            this.last = receivedAt;
            onStatus('Connected');
            onData(data);
          }
        } catch { /* Invalid messages never enter the telemetry stream. */ }
      };
      this.ws.onclose = () => { onStatus('Disconnected'); this.rejectPending(); };
      this.ws.onerror = () => onStatus('Disconnected');
      this.freshness = setInterval(() => { if (this.ws?.readyState === WebSocket.OPEN && (this.last === null || Date.now() - this.last > TELEMETRY_TIMEOUT_MS)) onStatus('Stale'); }, 500);
    } catch { onStatus('Disconnected'); }
  }
  command(action: Command, payload?: PID) {
    if (this.ws?.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Robot is disconnected.'));
    if (action !== 'estop' && (this.last === null || Date.now() - this.last > TELEMETRY_TIMEOUT_MS)) return Promise.reject(new Error('Fresh telemetry is required for this action.'));
    const id = ++this.sequence;
    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error('No firmware acknowledgement received.')); }, 4000);
      this.pending.set(id, { resolve, reject, timer });
      this.ws!.send(JSON.stringify({ type: 'command', id, action, ...(payload ? { parameters: payload } : {}) }));
    });
  }
  private rejectPending() { this.pending.forEach(p => { clearTimeout(p.timer); p.reject(new Error('Connection closed.')); }); this.pending.clear(); }
  close() { if (this.ws) { this.ws.onclose = null; this.ws.onmessage = null; this.ws.onerror = null; this.ws.onopen = null; this.ws.close(); } clearInterval(this.freshness); this.rejectPending(); }
}
