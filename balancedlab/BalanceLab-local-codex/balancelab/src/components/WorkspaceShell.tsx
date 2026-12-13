import { Activity, AudioWaveform, BookOpen, ChevronRight, Circle, CircleStop, Code2, LayoutDashboard, Settings, Shield, Square, Wifi, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { AccessibleDialog } from './AccessibleDialog';
import { sourceNames, type Connection, type Source, type Telemetry } from '../lib/types';

const sections = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'Real-time Telemetry', icon: Activity },
  { name: 'Guided Learning', icon: BookOpen },
  { name: 'Advanced Control', icon: Code2 },
] as const;
export type Section = typeof sections[number]['name'] | 'Settings';

export function SectionHeading({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="section-heading"><h1>{title}</h1>{children && <p>{children}</p>}</div>;
}

function pwm(value?: number) {
  if (value === undefined) return 'Unknown';
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;
}

type ShellProps = {
  section: Section; onNavigate: (section: Section) => void;
  source: Source; status: Connection; data: Telemetry | null;
  recording: boolean; canRecord: boolean; reviewingRecording: boolean; onRecord: () => void;
  onEmergency: () => Promise<unknown>; children: ReactNode;
};

export function WorkspaceShell(props: ShellProps) {
  const { section, source, status, data, recording } = props;
  const [showGuard, setShowGuard] = useState(false);
  const simulated = source === 'SIMULATION';
  const emergency = simulated ? props.onEmergency : undefined;
  const recordLabel = recording ? 'Stop recording' : source === 'LIVE' || source === 'VIRTUAL' ? 'Record observation' : 'Record experiment';
  return <div className="workspace-frame">
    <header className="workspace-header">
      <div className="workspace-nav">
        <button className="wordmark" onClick={() => props.onNavigate('Overview')} aria-label="BalanceLab overview">
          <span><AudioWaveform size={24}/></span>BalanceLab
        </button>
        <nav aria-label="Workspace sections">{sections.map(({ name, icon: Icon }) =>
          <button key={name} aria-current={section === name ? 'page' : undefined} onClick={() => props.onNavigate(name)}>
            <Icon size={17}/><span>{name}</span>
          </button>)}</nav>
        <button className="settings-link" aria-label="Settings" aria-current={section === 'Settings' ? 'page' : undefined} onClick={() => props.onNavigate('Settings')}><Settings size={18}/></button>
      </div>
      <div className="topbar workspace-status">
        <button className="source-link" onClick={() => props.onNavigate('Settings')}><Wifi size={15}/>{sourceNames[source]}</button>
        <span className="connection" data-fresh={status === 'Connected'}>{status}</span>
        <button className="guard-link" onClick={() => setShowGuard(true)}><Shield size={16}/>BalanceGuard<ChevronRight size={13}/></button>
        <button className="record-top" disabled={!recording && !props.canRecord} onClick={props.onRecord} title={source === 'MOCK' ? 'Choose Simulation, Virtual Robot or Live bench to record' : recordLabel} aria-label={recordLabel}>
          {recording ? <Square size={14}/> : <Circle size={14}/>}<span>{recording ? 'Stop recording' : 'Record'}</span>
        </button>
        {simulated && <button className="button emergency" aria-label="Emergency stop" onClick={props.onEmergency}><CircleStop size={16}/><span>Emergency stop</span></button>}
      </div>
    </header>
    <main className="workspace-main"><div className="main-content">{props.children}</div></main>
    {showGuard && !props.reviewingRecording && <AccessibleDialog titleId="guard-title" onClose={() => setShowGuard(false)} onEmergency={emergency}>
      <div className="panel-head"><h2 id="guard-title"><Shield size={18}/>BalanceGuard</h2><button className="icon-button" aria-label="Close BalanceGuard" onClick={() => setShowGuard(false)}><X size={18}/></button></div>
      <div className="settings-content guard-details"><p>{sourceNames[source]} · {status}</p><dl>
        <div><dt>Controller state</dt><dd>{data?.state ?? 'Unknown'}</dd></div>
        <div><dt>Left commanded PWM</dt><dd>{pwm(data?.motor_left_pct)}</dd></div>
        <div><dt>Right commanded PWM</dt><dd>{pwm(data?.motor_right_pct)}</dd></div>
        <div><dt>Physical motor supply</dt><dd>Unknown</dd></div>
        <div><dt>Software emergency stop</dt><dd>{simulated ? 'Simulation only' : 'Unavailable'}</dd></div>
      </dl><p>{simulated ? 'Motor commands and controller state are simulated.' : source === 'MOCK' ? 'Scripted example readings. No device connection.' : source === 'VIRTUAL' ? 'Synthetic telemetry over a local socket. No hardware attached.' : 'Read-only telemetry. Use the independent motor-power cutoff for a physical bench pulse.'}</p></div>
    </AccessibleDialog>}
  </div>;
}
