import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { SerialPortMock } from 'serialport';
import { WebSocket } from 'ws';
import { parseReading, startBridge } from './bridge.mjs';

test('streams USB sensor measurements over loopback and rejects commands locally', { timeout: 5000 }, async t => {
  SerialPortMock.binding.createPort('/bench-mock', { record: true });
  const serial = new SerialPortMock({ path: '/bench-mock', baudRate: 115200, autoOpen: false });
  const server = startBridge(serial, 0);

  t.after(async () => {
    for (const client of server.clients) client.terminate();
    await new Promise(resolve => server.close(resolve));
    if (serial.isOpen) await new Promise(resolve => serial.close(resolve));
  });

  await once(server, 'listening');
  const { address, port } = server.address();
  assert.equal(address, '127.0.0.1');
  const socket = new WebSocket(`ws://${address}:${port}/`);
  await once(socket, 'open');
  await once(socket, 'ping');

  const opened = once(serial, 'open');
  serial.open();
  await opened;

  async function readFrameAfter(action, client = socket) {
    const message = once(client, 'message');
    action();
    const [data] = await message;
    return JSON.parse(data.toString());
  }

  const first = await readFrameAfter(() => {
    serial.port.emitData('MPU6050 ready at 0x68\n');
    serial.port.emitData('accel[g] X=-0.24 Y=0.01 Z=0.97 | pitch=14.2 deg | gyro Y=-3.1 deg/s\r\n');
  });
  assert.deepEqual(first, {
    type: 'telemetry', timestamp_ms: first.timestamp_ms, angle_deg: 14.2,
    target_deg: 0, angular_velocity_dps: -3.1, state: 'DISARMED',
  });
  const second = await readFrameAfter(() => {
    serial.port.emitData('accel[g] X=0.25 Y=0.01 Z=0.97 | pitch=-14.5 deg | gyro Y=1.2 deg/s\n');
  });
  assert.equal(second.angle_deg, -14.5);
  assert.ok(second.timestamp_ms > first.timestamp_ms);

  const bench = new WebSocket(`ws://${address}:${port}/bench`);
  await once(bench, 'open');
  const telemetryFrame = once(socket, 'message');
  const raw = await readFrameAfter(() => serial.port.emitData(
    'Next R+ | L=-38 AB=11 skipped=43 | R=2 AB=11 skipped=19 | IMU ax=0.06 ay=0.02 az=1.11 g pitch=-2.9 deg | gyro X=-7.2 Y=-4.4 Z=3.9 deg/s\r\n',
  ), bench);
  const [telemetryData] = await telemetryFrame;
  const telemetry = JSON.parse(telemetryData.toString());
  assert.equal(telemetry.angle_deg, -2.9);
  assert.equal(telemetry.angular_velocity_dps, -4.4);
  assert.deepEqual(raw.encoders.left, { ticks: -38, ab: '11', skipped: 43 });
  assert.deepEqual(raw.imu.gyro_dps, { x: -7.2, y: -4.4, z: 3.9 });
  assert.equal(telemetry.motor_left_pct, undefined);
  assert.equal(telemetry.battery_voltage, undefined);

  for (const [status, left, right, active] of [
    ['Running L+', 20, 0, 'L+'], ['Running R-', 0, -20, 'R-'], ['Next L+', 0, 0, undefined],
  ]) {
    const appFrame = once(socket, 'message');
    const reading = await readFrameAfter(() => serial.port.emitData(
      `${status} | L=3 AB=00 skipped=0 | R=-4 AB=11 skipped=0 | PWM L=${left.toFixed(1)}% R=${right.toFixed(1)}% | IMU ax=0.06 ay=0.02 az=1.11 g pitch=-2.9 deg | gyro X=-7.2 Y=-4.4 Z=3.9 deg/s | Battery=11.42 V\n`,
    ), bench);
    const [frame] = await appFrame;
    const live = JSON.parse(frame.toString());
    assert.equal(live.motor_left_pct, left);
    assert.equal(live.motor_right_pct, right);
    assert.equal(live.battery_voltage, 11.42);
    assert.equal(reading.battery_voltage, 11.42);
    assert.deepEqual(reading.motor_pwm_pct, { left, right });
    assert.equal(reading.motor_test, active);
  }

  const appMessages = [];
  socket.on('message', data => appMessages.push(JSON.parse(data.toString())));
  const zeroImu = await readFrameAfter(() => serial.port.emitData(
    'Next R+ | L=-38 AB=11 skipped=43 | R=2 AB=11 skipped=19 | IMU ax=0.00 ay=0.00 az=0.00 g pitch=0.0 deg | gyro X=0.0 Y=0.0 Z=0.0 deg/s\n',
  ), bench);
  assert.equal(zeroImu.imu.pitch_deg, null);
  assert.deepEqual(zeroImu.imu.acceleration_g, { x: 0, y: 0, z: 0 });

  const batteryWithoutImu = await readFrameAfter(() => serial.port.emitData(
    'Next L+ | L=0 AB=00 skipped=0 | R=0 AB=00 skipped=0 | IMU unavailable | Battery=0.00 V\n',
  ), bench);
  assert.equal(batteryWithoutImu.imu, undefined);
  assert.equal(batteryWithoutImu.battery_voltage, 0);

  const signal = await readFrameAfter(() => serial.port.emitData('LA:1,LB:2,RA:5,RB:6\n'), bench);
  assert.deepEqual(signal.levels, { la: 1, lb: 0, ra: 1, rb: 0 });
  assert.ok(signal.received_timestamp_ms > raw.received_timestamp_ms);

  const ack = await readFrameAfter(() => socket.send(JSON.stringify({ type: 'command', id: 42, action: 'pid' })));
  assert.equal(ack.type, 'ack');
  assert.equal(ack.id, 42);
  assert.equal(ack.ok, false);
  assert.deepEqual(appMessages.map(message => message.type), ['ack']);
  assert.equal(serial.port.recording.length, 0);
});

test('parses encoder-only, gyro-only, and CSV readings without filling in absent measurements', () => {
  assert.deepEqual(parseReading('50ms (dt=50ms) | LA=1/4 | LB=0/3 | RA=1/0 | RB=1/0'), {
    type: 'encoder_pins', device_ms: 50, interval_ms: 50,
    levels: { la: 1, lb: 0, ra: 1, rb: 1 }, edges: { la: 4, lb: 3, ra: 0, rb: 0 },
  });
  assert.deepEqual(parseReading('left_ticks:-23,right_ticks:0'), {
    type: 'encoder_ticks', left_ticks: -23, right_ticks: 0,
  });
  assert.deepEqual(parseReading('gyro_x_dps:-7.20,gyro_y_dps:-4.40,gyro_z_dps:3.90'), {
    type: 'gyro_axes', gyro_dps: { x: -7.2, y: -4.4, z: 3.9 },
  });
  assert.deepEqual(parseReading('150,-23,0,,,,,L+'), {
    type: 'bench_reading', device_ms: 150, motor_test: 'L+', encoders: { left: { ticks: -23 }, right: { ticks: 0 } },
  });
  assert.deepEqual(parseReading('250,-23,0,-2.90,-7.20,-4.40,3.90,'), {
    type: 'bench_reading', device_ms: 250, motor_test: null,
    encoders: { left: { ticks: -23 }, right: { ticks: 0 } },
    imu: { pitch_deg: -2.9, gyro_dps: { x: -7.2, y: -4.4, z: 3.9 } },
  });
  assert.equal(parseReading('250,-23,0,-2.90,,,-3.90,'), null);
  assert.equal(parseReading('LA:1,LB:1,RA:5,RB:6'), null);
  assert.equal(parseReading('R+ complete | elapsed=2000 ms | dL=0 dR=0 ticks'), null);
});
