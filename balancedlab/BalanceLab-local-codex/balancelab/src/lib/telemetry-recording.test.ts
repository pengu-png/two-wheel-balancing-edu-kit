import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTelemetry} from './providers';
import {telemetryCSV} from './storage';

test('wireless recording exports encoder fault and motor command fields', () => {
  const base={type:'telemetry',timestamp_ms:42,angle_deg:3,target_deg:0,angular_velocity_dps:5};
  const fault=parseTelemetry({...base,state:'STOPPED',fixture_phase:'STOPPED',drive_enabled:true,zero_deg:1,
    stop_reason:'encoder',imu_only:false,accel_pitch:true,pid_request_pct:0,applied_us:0,left_ticks:-8,right_ticks:9,errL:1,errR:0})!;
  const legacy=parseTelemetry({...base,timestamp_ms:43})!;
  const [header,row,oldRow]=telemetryCSV([fault,legacy],42).split('\n');
  const index=(field:string)=>header.split(',').indexOf(field);
  assert.equal(row.split(',')[index('stop_reason')],'"encoder"');
  assert.equal(row.split(',')[index('applied_us')],'0');
  assert.equal(row.split(',')[index('left_ticks')],'-8');
  assert.equal(row.split(',')[index('errL')],'1');
  assert.equal(row.split(',')[index('errR')],'0');
  assert.equal(row.split(',')[index('imu_only')],'false');
  assert.equal(oldRow.split(',')[index('applied_us')],'');
  assert.equal(row.split(',')[index('event')],'release');
  assert.equal(oldRow.split(',')[index('event')],'');
  assert.equal(parseTelemetry({...base,fixture_phase:'READY',drive_enabled:true,zero_deg:0,errL:-1})?.errL,undefined);
});
