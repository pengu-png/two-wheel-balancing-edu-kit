import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isIPv4 } from 'node:net';
import { parseArgs } from 'node:util';
import { WebSocket, WebSocketServer } from 'ws';

const {values:options} = parseArgs({options:{
  host:{type:'string',default:'127.0.0.1'},
  port:{type:'string',default:'8080'},
  device:{type:'string',default:'BalanceLab virtual ESP32'},
  upstream:{type:'string',default:'ws://127.0.0.1:8787/ws'},
  source:{type:'string',default:'virtual'},
}});
const {host,device,source} = options;
const port = Number(options.port);
const upstream = new URL(options.upstream);
function local(ip) {
  return isIPv4(ip) && (ip.startsWith('127.') || ip.startsWith('192.168.') ||
    ip.startsWith('10.') || /^172\.(1[6-9]|2[0-9]|3[01])\./.test(ip));
}
if (!local(host) || !/^\d+$/.test(options.port) || port>65535 ||
    !['virtual','physical'].includes(source) || !device.trim() || device.length>80 ||
    !local(upstream.hostname) || upstream.protocol!=='ws:' || upstream.pathname!=='/ws' ||
    upstream.username || upstream.password || upstream.search || upstream.hash) {
  throw Error('Use a private IPv4 address or loopback, a numeric port, and a ws:// IPv4 /ws endpoint.');
}
const dist = fileURLToPath(new URL('./dist/',import.meta.url));
await stat(join(dist,'index.html')).catch(()=>{ throw Error('Run npm run build before starting the classroom.'); });
const types = new Map([
  ['.html','text/html; charset=utf-8'],['.js','text/javascript; charset=utf-8'],
  ['.css','text/css; charset=utf-8'],['.svg','image/svg+xml'],['.ico','image/x-icon'],
  ['.png','image/png'],['.woff2','font/woff2'],
]);
const headers = {
  'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':"default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};
function serveStatus(response,code,content,extra={}) {
  response.writeHead(code,{...headers,'Content-Type':'text/plain; charset=utf-8',...extra});
  response.end(content);
}
const server = createServer(async (request,response)=>{
  if (!allowedHost(request.headers.host)) return serveStatus(response,421,'Use the classroom address printed by the server.');
  if (request.method!=='GET' && request.method!=='HEAD') return serveStatus(response,405,'Read-only dashboard.',{Allow:'GET, HEAD'});
  const path = request.url;
  if (path==='/') return serveStatus(response,302,'Opening the classroom.',{Location:'/classroom'});
  let file;
  if (path==='/classroom') file = 'index.html';
  else if (/^\/(assets\/)?[a-zA-Z0-9_-]+\.(js|css|svg|ico|png|woff2)$/.test(path ?? '')) file = path.slice(1);
  else return serveStatus(response,404,'Page unavailable.');
  try {
    const path = join(dist,file);
    const info = await stat(path);
    if (!info.isFile()) return serveStatus(response,404,'Page unavailable.');
    response.writeHead(200,{...headers,'Content-Type':types.get(extname(file)),'Content-Length':info.size});
    if (request.method==='HEAD') return response.end();
    createReadStream(path).on('error',()=>response.destroy()).pipe(response);
  } catch { serveStatus(response,404,'Page unavailable.'); }
});
function allowedHost(value) {
  const assigned = server.address()?.port;
  const suffix = assigned===80 ? '' : ':'+assigned;
  return value===host+suffix || (host==='127.0.0.1' && value==='localhost'+suffix);
}
const viewers = new WebSocketServer({noServer:true,maxPayload:1024});
server.on('upgrade',(request,socket,head)=>{
  if (request.url!=='/observe' || !allowedHost(request.headers.host) ||
      request.headers.origin!=='http://'+request.headers.host || viewers.clients.size>=32) {
    return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
  }
  viewers.handleUpgrade(request,socket,head,viewer=>viewers.emit('connection',viewer));
});

let upstreamState = 'Connecting';
let lastSample = 0;
let upstreamSocket;
let retry;
let heartbeat;
function broadcast(frame) {
  const wire = JSON.stringify(frame);
  for (const viewer of viewers.clients) {
    if (viewer.readyState===WebSocket.OPEN && viewer.bufferedAmount<65536) viewer.send(wire);
  }
}
function room() {
  broadcast({type:'room', device,source,viewers:viewers.clients.size,state:upstreamState});
}
function update(state) {
  if (upstreamState===state) return;
  upstreamState = state;
  room();
}
viewers.on('connection',viewer=>{
  viewer.on('error',()=>viewer.terminate());
  viewer.on('message',()=>viewer.close(1008,'Read-only viewer'));
  viewer.on('close',room);
  room();
});

// Only send known telemetry fields to browsers. Downstream frames are never passed upstream.
function telemetry(raw) {
  let frame;
  try { frame = JSON.parse(raw.toString()); } catch { return; }
  if (frame?.type!=='telemetry' || !['timestamp_ms','angle_deg','target_deg'].every(key=>Number.isFinite(frame[key])) ||
      frame.timestamp_ms<0 || (source==='virtual' ? !frame.virtual : Object.hasOwn(frame,'virtual'))) return;
  const {timestamp_ms,angle_deg,target_deg} = frame;
  const sample = {type:'telemetry',timestamp_ms,angle_deg,target_deg};
  for (const key of ['angular_velocity_dps','motor_left_pct','motor_right_pct','battery_voltage','control_hz']) {
    if (Number.isFinite(frame[key])) sample[key] = frame[key];
  }
  if (['BALANCING','ARMED','DISARMED','STOPPED','FALLEN','ESTOP'].includes(frame.state)) sample.state=frame.state;
  return sample;
}
function connect() {
  if (upstreamState!=='Disconnected') update('Connecting');
  const socket = new WebSocket(upstream,{handshakeTimeout:3000,maxPayload:8192,followRedirects:false});
  upstreamSocket = socket;
  socket.on('open',()=>{ lastSample=0; update('Stale'); });
  socket.on('error',()=>socket.terminate());
  socket.on('close',()=>{
    lastSample=0;
    update('Disconnected');
    retry=setTimeout(connect,2000);
  });
  socket.on('message',(raw,binary)=>{
    const sample = !binary && telemetry(raw);
    if (!sample) return;
    lastSample=performance.now();
    update('Connected');
    broadcast(sample);
  });
}
server.on('listening',()=>{
  console.log('Classroom http://'+host+':'+server.address().port+'/classroom');
  connect();
  heartbeat=setInterval(()=>{
    if (upstreamState==='Connected' && performance.now()-lastSample>2000) update('Stale');
  },250);
});
server.listen(port,host);
process.on('SIGINT',()=>{
  clearTimeout(retry);
  clearInterval(heartbeat);
  upstreamSocket?.removeAllListeners('close');
  upstreamSocket?.terminate();
  for (const viewer of viewers.clients) viewer.terminate();
  viewers.close();
  server.close();
});
