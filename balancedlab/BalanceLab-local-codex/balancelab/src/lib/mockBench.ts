import type { DataProvider } from './providers';
import type { Connection, Telemetry } from './types';

// Scripted examples exercise independent controller and PWM displays without opening a socket.
export class MockBenchProvider implements DataProvider {
  private timer?: ReturnType<typeof setInterval>;
  connect(onData: (sample: Telemetry) => void, onStatus: (status: Connection) => void) {
    let timestamp = 0;
    const publish = () => {
      const pulse = Math.floor(timestamp / 2000) % 3;
      onData({ type: 'telemetry', timestamp_ms: timestamp, angle_deg: 1.5, target_deg: 0,
        angular_velocity_dps: 0, motor_left_pct: pulse === 1 ? 20 : 0,
        motor_right_pct: pulse === 2 ? -20 : 0, battery_voltage: 11.2, state: 'DISARMED' });
      timestamp += 100;
    };
    publish();
    onStatus('Connected');
    this.timer = setInterval(publish, 100);
  }
  async command() { throw new Error('Mock bench readings are read-only.'); }
  close() { clearInterval(this.timer); }
}
