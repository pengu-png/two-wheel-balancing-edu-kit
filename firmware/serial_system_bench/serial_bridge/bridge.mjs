import { setTimeout as delay } from 'node:timers/promises';
import { ReadlineParser, SerialPort } from 'serialport';
import { WebSocket, WebSocketServer } from 'ws';

const imuLine = /^IMU ax=(-?\d+\.\d+) ay=(-?\d+\.\d+) az=(-?\d+\.\d+) g pitch=(-?\d+\.\d+) deg \| gyro X=(-?\d+\.\d+) Y=(-?\d+\.\d+) Z=(-?\d+\.\d+) deg\/s$/;
const monitorLine = /^((?:Next|Running) [LR][+-]|PWM disabled) \| L=(-?\d+) AB=([01]{2}) skipped=(\d+) \| R=(-?\d+) AB=([01]{2}) skipped=(\d+) \| (.+)$/;
const motorLine = /^PWM L=(-?\d+\.\d+)% R=(-?\d+\.\d+)% \| (.+)$/;
const batterySuffix = / \| Battery=(\d+\.\d+) V$/;
const pinLine = /^(\d+)ms \(dt=(\d+)ms\) \| LA=([01])\/(\d+) \| LB=([01])\/(\d+) \| RA=([01])\/(\d+) \| RB=([01])\/(\d+)$/;
const signalLine = /^LA:([01]),LB:([23]),RA:([45]),RB:([67])$/;
const encoderPlotLine = /^left_ticks:(-?\d+),right_ticks:(-?\d+)$/;
const gyroPlotLine = /^gyro_x_dps:(-?\d+\.\d+),gyro_y_dps:(-?\d+\.\d+),gyro_z_dps:(-?\d+\.\d+)$/;
const imuOnlyLine = /^accel\[g\] X=-?\d+\.\d+ Y=-?\d+\.\d+ Z=-?\d+\.\d+ \| pitch=(-?\d+\.\d+) deg \| gyro Y=(-?\d+\.\d+) deg\/s$/;
const host = '127.0.0.1';
const defaultPort = 8787;
const maxBenchBufferBytes = 64 * 1024;

export function parseReading(line) {
  const text = line.trim();
  const monitor = monitorLine.exec(text);
  if (monitor) {
    const [, status, left, leftAb, leftSkipped, right, rightAb, rightSkipped, suffix] = monitor;
    const counters = [left, leftSkipped, right, rightSkipped].map(Number);
    if (!counters.every(Number.isSafeInteger)) return null;
    const reading = {
      type: 'bench_reading',
      next_test: status.startsWith('Next ') ? status.slice(5) : null,
      encoders: {
        left: { ticks: counters[0], ab: leftAb, skipped: counters[1] },
        right: { ticks: counters[2], ab: rightAb, skipped: counters[3] },
      },
    };
    if (status.startsWith('Running ')) reading.motor_test = status.slice(8);
    const pwm = motorLine.exec(suffix);
    if (pwm) {
      const leftPct = Number(pwm[1]);
      const rightPct = Number(pwm[2]);
      if (![leftPct, rightPct].every(value => Math.abs(value) <= 100)) return null;
      reading.motor_pwm_pct = { left: leftPct, right: rightPct };
    }
    const sensorText = pwm ? pwm[3] : suffix;
    const battery = batterySuffix.exec(sensorText);
    const imuText = battery ? sensorText.slice(0, battery.index) : sensorText;
    if (battery && Number.isFinite(Number(battery[1]))) {
      reading.battery_voltage = Number(battery[1]);
    }
    const imu = imuLine.exec(imuText)?.slice(1).map(Number);
    if (imu?.every(Number.isFinite)) {
      const [ax, ay, az, pitch, x, y, z] = imu;
      reading.imu = {
        pitch_deg: ax === 0 && ay === 0 && az === 0 ? null : pitch,
        acceleration_g: { x: ax, y: ay, z: az }, gyro_dps: { x, y, z },
      };
    } else if (imuText !== 'IMU unavailable') {
      return null;
    }
    return reading;
  }

  const signals = signalLine.exec(text)?.slice(1).map(Number);
  if (signals) {
    const [la, lb, ra, rb] = signals;
    return { type: 'encoder_signal', levels: { la, lb: lb - 2, ra: ra - 4, rb: rb - 6 } };
  }

  const pins = pinLine.exec(text)?.slice(1).map(Number);
  if (pins?.every(Number.isSafeInteger)) {
    const [device_ms, interval_ms, la, laEdges, lb, lbEdges, ra, raEdges, rb, rbEdges] = pins;
    return {
      type: 'encoder_pins', device_ms, interval_ms,
      levels: { la, lb, ra, rb }, edges: { la: laEdges, lb: lbEdges, ra: raEdges, rb: rbEdges },
    };
  }

  const ticks = encoderPlotLine.exec(text)?.slice(1).map(Number);
  if (ticks?.every(Number.isSafeInteger)) {
    return { type: 'encoder_ticks', left_ticks: ticks[0], right_ticks: ticks[1] };
  }

  const gyro = gyroPlotLine.exec(text)?.slice(1).map(Number);
  if (gyro?.every(Number.isFinite)) {
    const [x, y, z] = gyro;
    return { type: 'gyro_axes', gyro_dps: { x, y, z } };
  }

  const oldImu = imuOnlyLine.exec(text)?.slice(1).map(Number);
  if (oldImu?.every(Number.isFinite)) {
    return { type: 'bench_reading', imu: { pitch_deg: oldImu[0], gyro_dps: { y: oldImu[1] } } };
  }

  const cells = text.split(',');
  if (cells.length !== 8) return null;
  const [device, left, right, pitch, x, y, z, motor] = cells;
  if (!/^\d+$/.test(device) || !/^-?\d+$/.test(left) || !/^-?\d+$/.test(right) ||
      !/^(?:[LR][+-])?$/.test(motor)) return null;
  const [device_ms, leftTicks, rightTicks] = [device, left, right].map(Number);
  if (![device_ms, leftTicks, rightTicks].every(Number.isSafeInteger)) return null;
  const reading = {
    type: 'bench_reading', device_ms, motor_test: motor || null,
    encoders: { left: { ticks: leftTicks }, right: { ticks: rightTicks } },
  };
  const imu = [pitch, x, y, z];
  if (imu.every(value => /^-?\d+\.\d+$/.test(value) && Number.isFinite(Number(value)))) {
    const [angle, gx, gy, gz] = imu.map(Number);
    reading.imu = { pitch_deg: angle, gyro_dps: { x: gx, y: gy, z: gz } };
  } else if (imu.some(Boolean)) {
    return null;
  }
  return reading;
}

export function startBridge(serial, port = defaultPort) {
  const server = new WebSocketServer({ host, port, maxPayload: 512 });
  const lines = serial.pipe(new ReadlineParser());
  const benchClients = new WeakSet();
  let lastTimestamp = -1;

  lines.on('data', line => {
    const reading = parseReading(line);
    if (!reading) return;

    lastTimestamp = Math.max(Math.floor(performance.now()), lastTimestamp + 1);
    const benchFrame = JSON.stringify({ ...reading, received_timestamp_ms: lastTimestamp });
    const telemetry = Number.isFinite(reading.imu?.pitch_deg) && (!reading.motor_test || reading.motor_pwm_pct) && JSON.stringify({
      type: 'telemetry',
      timestamp_ms: lastTimestamp,
      angle_deg: reading.imu.pitch_deg,
      target_deg: 0,
      angular_velocity_dps: reading.imu.gyro_dps.y,
      ...(reading.battery_voltage !== undefined && { battery_voltage: reading.battery_voltage }),
      ...(reading.motor_pwm_pct && {
        motor_left_pct: reading.motor_pwm_pct.left,
        motor_right_pct: reading.motor_pwm_pct.right,
      }),
      state: 'DISARMED',
    });
    server.emit('sample', reading);
    for (const client of server.clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      if (benchClients.has(client)) {
        if (client.bufferedAmount < maxBenchBufferBytes) client.send(benchFrame);
        else client.close(1008, 'Bench client fell behind');
      } else if (telemetry && client.bufferedAmount === 0) {
        client.send(telemetry);
      }
    }
  });

  server.on('connection', (client, request) => {
    client.on('error', () => client.terminate());
    if (request.url === '/bench') benchClients.add(client);
    else if (request.url !== '/' && request.url !== '/ws') {
      client.close(1008, 'Unknown bridge endpoint');
      return;
    }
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
  const reset = process.argv[3] === '--reset';
  const serial = new SerialPort({ path, baudRate: 115200, autoOpen: false });
  const server = startBridge(serial);
  let stopping = false;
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
      console.log(`Reading ${path} at 115200 baud.`);
      console.log(`BalanceLab: ws://${host}:${defaultPort}/`);
      console.log(`Raw bench data: ws://${host}:${defaultPort}/bench`);
      if (reset) {
        console.log(`Resetting the ESP32 once via ${path}.`);
        await setResetLine(true);
        await delay(120);
        if (!stopping) await setResetLine(false);
      }
    } catch (error) {
      stop(new Error(`Cannot read ${path}. Close Arduino Serial Monitor and Serial Plotter and check the selected port. ${error.message}`));
    }
  });
  serial.once('data', () => console.log(`Receiving serial bytes from ${path}.`));
  server.once('sample', reading => console.log(`First ESP32 reading: ${JSON.stringify(reading)}`));
  server.once('error', stop);
  serial.once('error', stop);
  serial.once('close', () => stop(new Error(`${path} disconnected.`)));
  process.once('SIGINT', () => stop());
}
