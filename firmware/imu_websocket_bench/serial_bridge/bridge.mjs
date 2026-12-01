import { setTimeout as delay } from 'node:timers/promises';
import { ReadlineParser, SerialPort } from 'serialport';
import { WebSocket, WebSocketServer } from 'ws';

const sampleLine = /^accel\[g\] X=-?\d+\.\d+ Y=-?\d+\.\d+ Z=-?\d+\.\d+ \| pitch=(-?\d+\.\d+) deg \| gyro Y=(-?\d+\.\d+) deg\/s$/;
const host = '127.0.0.1';
const defaultPort = 8787;

export function startBridge(serial, port = defaultPort) {
  const server = new WebSocketServer({ host, port, maxPayload: 512 });
  const lines = serial.pipe(new ReadlineParser());
  let lastTimestamp = -1;

  lines.on('data', line => {
    const match = sampleLine.exec(line.trim());
    if (!match) return;
    const angle = Number(match[1]);
    const angularVelocity = Number(match[2]);
    if (!Number.isFinite(angle) || !Number.isFinite(angularVelocity)) return;

    lastTimestamp = Math.max(Math.floor(performance.now()), lastTimestamp + 1);
    const telemetry = JSON.stringify({
      type: 'telemetry',
      timestamp_ms: lastTimestamp,
      angle_deg: angle,
      target_deg: 0,
      angular_velocity_dps: angularVelocity,
      state: 'DISARMED',
    });
    server.emit('sample', angle);
    for (const client of server.clients) {
      if (client.readyState === WebSocket.OPEN && client.bufferedAmount === 0) client.send(telemetry);
    }
  });

  server.on('connection', client => {
    client.on('error', () => client.terminate());
    client.on('message', (message, isBinary) => {
      if (isBinary) return;
      let command;
      try {
        command = JSON.parse(message.toString());
      } catch {
        return;
      }
      const id = command?.id;
      if (command?.type !== 'command' || !Number.isSafeInteger(id) || id < 0 || id > 0xffffffff) return;
      client.send(JSON.stringify({
        type: 'ack',
        id,
        ok: false,
        error: 'The USB sensor bench bridge rejects robot commands.',
      }));
    });
  });

  // The bench USB adapter delivers readings continuously with periodic socket activity.
  const keepalive = setInterval(() => {
    for (const client of server.clients) {
      if (client.readyState === WebSocket.OPEN) client.ping();
    }
  }, 250);
  server.once('close', () => {
    clearInterval(keepalive);
    serial.unpipe(lines);
    lines.destroy();
  });
  return server;
}

if (import.meta.main) {
  const path = process.argv[2] ?? 'COM8';
  const serial = new SerialPort({ path, baudRate: 115200, autoOpen: false });
  const server = startBridge(serial);
  let stopping = false;
  let receivedBytes = false;
  const setResetLine = rts => new Promise((resolve, reject) => {
    serial.set({ dtr: false, rts }, error => error ? reject(error) : resolve());
  });

  function stop(error) {
    if (stopping) return;
    stopping = true;
    if (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
    for (const client of server.clients) client.terminate();
    server.close();
    if (serial.isOpen) serial.close();
  }

  server.once('listening', async () => {
    try {
      await new Promise((resolve, reject) => serial.open(error => error ? reject(error) : resolve()));
      if (stopping) {
        serial.close();
        return;
      }
      await setResetLine(false);
      console.log(`Reading ${path} at 115200 baud. Connect BalanceLab to ws://${host}:${defaultPort}/`);
      await delay(2000);
      if (!receivedBytes && !stopping) {
        console.log(`${path} is silent. Resetting the ESP32 once.`);
        await setResetLine(true);
        await delay(120);
        if (!stopping) await setResetLine(false);
      }
    } catch (error) {
      stop(new Error(`Cannot read ${path}. Close Arduino Serial Monitor and check the selected port. ${error.message}`));
    }
  });
  server.once('sample', angle => console.log(`Receiving MPU6050 readings. First pitch: ${angle} degrees.`));
  server.once('error', stop);
  serial.once('data', () => { receivedBytes = true; });
  serial.once('error', stop);
  serial.once('close', () => stop(new Error(`${path} disconnected.`)));
  process.once('SIGINT', () => stop());
}
