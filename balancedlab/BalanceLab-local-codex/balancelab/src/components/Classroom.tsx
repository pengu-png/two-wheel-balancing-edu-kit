import { Radio, Users } from 'lucide-react';
import { useClassroom } from '../lib/useClassroom';
import { RealtimeChart } from './RealtimeChart';
import '../studio.css';

export function Classroom() {
  const {room,status,history,sample} = useClassroom();
  const number = (value:number|undefined,places:number,unit:string)=>
    value===undefined?'Unavailable':value.toFixed(places)+unit;
  return <div className="classroom-page"><main className="classroom foundation">
    <header className="classroom-heading">
      <div><p>BalanceLab Classroom</p><h1>{room?.device ?? 'Classroom telemetry'}</h1></div>
      <span><Users size={17}/> {room?.viewers ?? '—'} {room?.viewers===1?'observer':'observers'}</span>
    </header>
    <section className="panel studio-body">
      <div className="studio-actions">
        <strong><Radio size={14}/> {room?.source==='virtual'?'Virtual ESP32 · Synthetic readings':
          room?.source==='physical'?'Physical ESP32 bench':'Waiting for room details'}</strong>
        <strong role="status" className={status==='Connected'?'green-text':'amber-text'}>{status}</strong>
        <span>Read-only observer</span>
      </div>
      <dl className="classroom-readings">
        <div><dt>Pitch</dt><dd>{number(sample?.angle_deg,2,'°')}</dd></div>
        <div><dt>Angular velocity</dt><dd>{number(sample?.angular_velocity_dps,1,'°/s')}</dd></div>
        <div><dt>Battery</dt><dd>{number(sample?.battery_voltage,2,' V')}</dd></div>
        <div><dt>Controller</dt><dd>{sample?.state ?? 'Unknown'}</dd></div>
        <div><dt>Commanded PWM · L / R</dt><dd>{number(sample?.motor_left_pct,0,'%')} / {number(sample?.motor_right_pct,0,'%')}</dd></div>
        <div><dt>Physical motor supply</dt><dd>{room?.source==='virtual'?'Unavailable':'Unknown'}</dd></div>
      </dl>
    </section>
    <RealtimeChart key={room?.source} history={history} title={status==='Connected'?'Pitch response':'Pitch history · Waiting for fresh data'}
      mode={room?.source==='virtual'?'VIRTUAL':'LIVE'} light/>
  </main></div>;
}
