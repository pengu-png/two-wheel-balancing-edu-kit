import { virtualUrl, type Telemetry } from '../lib/types';

export function VirtualDevice({ sample, history }: {sample: Telemetry | null; history: Telemetry[]}) {
  const v = sample?.virtual;
  const window = history.slice(-41);
  const first = window[0];
  const last = window.at(-1);
  const duration = last && first ? last.timestamp_ms - first.timestamp_ms : 0;
  const usable = v && duration > 0 && window.every((s,i) => !i || s.timestamp_ms > window[i-1].timestamp_ms);
  const gaps = usable && first.virtual && last?.virtual
    ? last.virtual.sequence - first.virtual.sequence - window.length + 1 : null;
  return <section className="virtual-device" aria-label="Virtual device information">
    <h3>Virtual ESP32 · Read only</h3>
    <p>Synthetic sensor data from <code>{virtualUrl}</code>. Run <code>npm run virtual</code> in the app folder. Closed connections retry every 2 seconds.</p>
    <div className="connection-summary">
      <span>Scenario</span><strong>{v?.scenario ?? 'Unavailable'}</strong>
      <span>Observers</span><strong>{v?.observers ?? '—'}</strong>
      <span>Device uptime</span><strong>{sample ? (sample.timestamp_ms/1000).toFixed(1)+' s' : '—'}</strong>
      <span>Sample rate</span><strong>{usable ? ((window.length-1)*1000/duration).toFixed(1)+' Hz' : '—'}</strong>
      <span>Missing frames</span><strong>{gaps ?? '—'}</strong>
      <span>Ticks L / R</span><strong>{v?.left ?? '—'} / {v?.right ?? '—'}</strong>
    </div>
    <p>Rate and gaps use the last 41 samples. In the server terminal try <code>physics</code> for a simulated recovery, <code>loss</code>, <code>delay</code> or <code>pause</code>. Enter <code>normal</code> to recover.</p>
  </section>;
}
