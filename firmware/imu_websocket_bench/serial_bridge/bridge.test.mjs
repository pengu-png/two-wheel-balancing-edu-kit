import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { SerialPortMock } from 'serialport';
import { WebSocket } from 'ws';
import { startBridge } from './bridge.mjs';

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
  const keepalive = once(socket, 'ping');
  await once(socket, 'open');
  await keepalive;

  const opened = once(serial, 'open');
  serial.open();
  await opened;

  async function readFrameAfter(action) {
    const message = once(socket, 'message');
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

  const ack = await readFrameAfter(() => socket.send(JSON.stringify({ type: 'command', id: 42, action: 'pid' })));
  assert.equal(ack.type, 'ack');
  assert.equal(ack.id, 42);
  assert.equal(ack.ok, false);
  assert.equal(serial.port.recording.length, 0);
});
