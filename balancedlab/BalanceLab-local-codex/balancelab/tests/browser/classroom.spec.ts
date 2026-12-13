import {test,expect} from '@playwright/test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import { WebSocket, WebSocketServer } from 'ws';

test('two classroom viewers share one read-only device stream and recover',async({browser},info)=>{
  const upstream = new WebSocketServer({host:'127.0.0.1',port:0});
  await once(upstream,'listening');
  const address = upstream.address();
  if (!address || typeof address==='string') throw Error('Fixture failed to bind');
  const room = spawn(process.execPath,['classroom.mjs','--port','0','--device','Classroom test robot',
    '--upstream','ws://127.0.0.1:'+address.port+'/ws']);
  let sent = 0;
  let connections = 0;
  let paused = false;
  const fixture = {
    type:'telemetry',angle_deg:8,target_deg:0,battery_voltage:11.45,motor_left_pct:20,state:'DISARMED',
    virtual:{scenario:'classroom-test'},
  };
  let time = 0;
  const ticker = setInterval(()=>{
    time+=50;
    if (!paused) for (const socket of upstream.clients) {
      if (socket.readyState===WebSocket.OPEN) socket.send(JSON.stringify({...fixture,timestamp_ms:time}));
    }
  },50);
  const contexts = [];
  upstream.on('connection',socket=>{ connections++; socket.on('message',()=>sent++); });
  try {
    const [data] = await Promise.race([once(room.stdout,'data'),once(room,'exit').then(()=>{ throw Error('Room server failed to start'); })]);
    const url = String(data).match(/http:\/\/[^\s]+/)?.[0];
    if (!url) throw Error('Missing classroom URL');
    const first = await browser.newContext({viewport:info.project.use.viewport});
    const second = await browser.newContext();
    contexts.push(first,second);
    const a = await first.newPage();
    const b = await second.newPage();
    await Promise.all([a.goto(url),b.goto(url)]);
    await expect(a.getByRole('heading',{name:'Classroom test robot'})).toBeVisible();
    await expect(a.getByRole('status')).toHaveText('Connected');
    await expect(b.getByRole('status')).toHaveText('Connected');
    await expect(a.getByText('2 observers')).toBeVisible();
    await expect(b.getByText('11.45 V')).toBeVisible();
    await expect(a.locator('.classroom-readings')).toContainText('DISARMED');
    await expect(a.locator('.classroom-readings')).toContainText('20% / Unavailable');
    await expect(a.getByText('Virtual ESP32 · Synthetic readings')).toBeVisible();
    await expect(a.getByRole('button',{name:/arm|stop|motor|apply/i})).toHaveCount(0);
    expect(connections).toBe(1);
    await a.screenshot({path:info.outputPath('classroom.png'),fullPage:true});
    expect(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const endpoint = new URL('/observe',url);
    endpoint.protocol = 'ws:';
    const hostile = new WebSocket(endpoint,{origin:'http://127.0.0.1:1'});
    await expect(once(hostile,'open')).rejects.toThrow(/403/);
    const writer = new WebSocket(endpoint,{origin:new URL(url).origin});
    await once(writer,'open');
    writer.send(JSON.stringify({type:'command',action:'arm'}));
    const [code] = await once(writer,'close');
    expect(code).toBe(1008);
    expect(sent).toBe(0);
    paused = true;
    await expect(a.getByRole('status')).toHaveText('Stale');
    await expect(a.getByText('11.45 V')).toHaveCount(0);
    paused = false;
    await expect(a.getByRole('status')).toHaveText('Connected');
    for (const socket of upstream.clients) socket.close();
    await expect(a.getByRole('status')).toHaveText('Disconnected');
    await expect(a.getByRole('status')).toHaveText('Connected');
    await expect(b.getByRole('status')).toHaveText('Connected');
    expect(connections).toBe(2);
    expect(sent).toBe(0);
    await second.close();
    await expect(a.getByText('1 observer')).toBeVisible();
  } finally {
    clearInterval(ticker);
    for (const context of contexts) await context.close();
    room.kill();
    for (const socket of upstream.clients) socket.terminate();
    upstream.close();
  }
});
