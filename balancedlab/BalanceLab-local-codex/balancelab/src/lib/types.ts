export type PID = { kp: number; ki: number; kd: number };
export type RobotState = 'BALANCING' | 'ARMED' | 'DISARMED' | 'STOPPED' | 'FALLEN' | 'ESTOP';
export type Telemetry = {
  wheel_rad?: number; position_m?: number; speed_mps?: number; torque_nm?: number; true_angle_deg?: number;
  virtual?: { scenario: string; sequence: number; observers: number; left: number | null; right: number | null };
  type: 'telemetry'; timestamp_ms: number; angle_deg: number; target_deg: number;
  angular_velocity_dps?: number; motor_left_pct?: number; motor_right_pct?: number;
  battery_voltage?: number; control_hz?: number; state?: RobotState;
};
export const virtualUrl = 'ws://127.0.0.1:8787/ws';
export const sourceNames = { VIRTUAL: 'Virtual Robot', SIMULATION: 'Simulation', LIVE: 'Live bench', MOCK: 'Mock bench' } as const;
export type Source = keyof typeof sourceNames;
export type Connection = 'Connected' | 'Connecting' | 'Disconnected' | 'Stale';
export type Command = 'pid' | 'arm' | 'disarm' | 'start' | 'stop' | 'estop' | 'reset' | 'disturb';
export type LearningMode = 'Play' | 'Learn' | 'Engineer';
export const observationEndLabels = {
  manual: 'Stopped by operator',
  stale: 'Telemetry went stale',
  disconnected: 'Connection lost',
  'timestamp-reset': 'Device timestamp moved backwards',
  'sample-limit': 'Sample limit reached',
} as const;
export type ObservationEnd = keyof typeof observationEndLabels;
type SessionDetails = { id: string; name: string; date: string; samples: Telemetry[]; notes: string; kind: string };
export type PidSession = SessionDetails & {
  recordingType?: undefined; mode: string; pid: PID; model?: string; protocol?: 'push-v1'; completed?: boolean; prediction?: string;
};
export type BenchObservation = SessionDetails & {
  recordingType: 'bench-observation'; mode: 'LIVE' | 'VIRTUAL'; pid: null; endpointOrigin: string; endedBy: ObservationEnd;
  model?: never; protocol?: never; completed?: never; prediction?: never;
};
export type Session = PidSession | BenchObservation;
export type GainRanges = Record<keyof PID, { min: number; max: number; step: number }>;
export const DEFAULT_PID: PID = { kp: 32, ki: 0.8, kd: 4.2 };
export const DEFAULT_RANGES: GainRanges = { kp: { min: 0, max: 80, step: 0.1 }, ki: { min: 0, max: 10, step: 0.1 }, kd: { min: 0, max: 15, step: 0.1 } };
