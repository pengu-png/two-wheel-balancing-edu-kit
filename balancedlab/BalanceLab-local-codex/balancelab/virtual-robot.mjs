import { Pendulum } from './src/lib/physics.ts';
import { DEFAULT_PID } from './src/lib/types.ts';
import { WebSocketServer, WebSocket } from 'ws';
import { createInterface } from 'node:readline';

// One shared synthetic timeline, independent of observer count.
const server = new WebSocketServer({
  host: '127.0.0.1', port: 8787, path: '/ws', maxPayload: 4096,
  verifyClient: ({origin}) => !origin || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin),
});
const scenarios = ['normal','physics','delay','loss','pause','imu','encoder','battery','invalid','disconnect','restart'];
let scenario = 'normal';
let epoch = performance.now();
let sequence = 0;
let plant = new Pendulum();
let frames = 0;
const queue = [];
server.on('listening', () => console.log('Virtual Robot ws://127.0.0.1:8787/ws • enter ' + scenarios.join(', ')));
server.on('connection', socket => {
  socket.on('error', () => socket.terminate());
  socket.on('message', raw => {
    try {
      const {id} = JSON.parse(raw.toString());
      if (Number.isSafeInteger(id)) socket.send(JSON.stringify({type:'ack', id, ok:false, error:'Read-only virtual robot'}));
    } catch { /* Ignore malformed requests. */ }
  });
});
createInterface({input:process.stdin}).on('line', line => {
  const next = line.trim();
  if (!scenarios.includes(next)) return console.log(scenarios.join(', '));
  queue.length = 0;
  if (next === 'physics' || next === 'restart' || scenario === 'physics') {
    epoch = performance.now();
    plant = new Pendulum();
    frames = 0;
  }
  if (next === 'disconnect') for (const client of server.clients) client.close(1012);
  scenario = ['restart','disconnect'].includes(next) ? 'normal' : next;
  console.log('Scenario:', scenario);
});

setInterval(() => {
  const ms = Math.floor(performance.now() - epoch);
  const t = ms / 1000;
  sequence++;
  if (scenario === 'pause' || (scenario === 'loss' && sequence % 3 === 0)) return;
  const packet = {
    type:'telemetry', timestamp_ms:ms, target_deg:0, state:'DISARMED',
    angle_deg:scenario === 'imu' ? null : 7*Math.sin(t),
    angular_velocity_dps:7*Math.cos(t), motor_left_pct:0, motor_right_pct:0,
    battery_voltage:scenario === 'battery' ? 9.6 : 11.6 + 0.04*Math.cos(t),
    virtual:{scenario, sequence, observers:server.clients.size,
      left:scenario === 'encoder' ? null : Math.round(120*Math.sin(t)),
      right:scenario === 'encoder' ? null : Math.round(119*Math.sin(t))},
  };
  if (scenario === 'physics') {
    if (frames++ === 80) plant.push();
    for (let i=0;i<10;i++) plant.step(DEFAULT_PID);
    Object.assign(packet, plant.sample(), {state:plant.fallen ? 'FALLEN' : 'BALANCING', control_hz:200});
    // Estimated 600 counts per revolution, mirrored drive.
    const ticks = Math.round(600*plant.position/(2*Math.PI*plant.parameters.radius));
    packet.virtual.left = packet.virtual.right = ticks;
  }
  queue.push({due:ms + (scenario === 'delay' ? 500 : 0),
    data:scenario === 'invalid' ? '{' : JSON.stringify(packet)});
  while (queue.length && queue[0].due <= ms) {
    const {data} = queue.shift();
    for (const client of server.clients) {
      if (client.readyState === WebSocket.OPEN && client.bufferedAmount < 65536) client.send(data);
    }
  }
}, 50);
