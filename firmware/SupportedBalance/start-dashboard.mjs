import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const host = '127.0.0.1';
const ports = [5173, 4173]; // The firmware accepts exactly these dashboard origins.
const marker = '/__balancelab_wireless';
const address = port => 'http://' + host + ':' + port;
function show(port) {
  console.log('Open ' + address(port) + '/');
  console.log('Stay on HONOR X9d1 (2.4 GHz). In Settings, paste the full private URL from Setup-HONOR.cmd, save and select Live robot.');
}

async function start() {
  for (const port of ports) {
    try {
      const result = await fetch(address(port) + marker, {signal: AbortSignal.timeout(1200), redirect:'error'});
      if (result.headers.get('x-balancelab') === 'wireless-fixture-v1') {
        console.log('Wireless dashboard already running.');
        return show(port);
      }
    } catch { /* A free port has no HTTP server. */ }
  }
  const local = createRequire(resolve('package.json'));
  const {createServer} = await import(pathToFileURL(local.resolve('vite/package.json').replace(/package\.json$/, 'dist/node/index.js')));
  for (const port of ports) {
    const server = await createServer({
      server:{host,port,strictPort:true},
      plugins:[{name:'wireless-dashboard',configureServer(vite) {
        vite.middlewares.use(marker, (_req,res) => {
          res.setHeader('x-balancelab','wireless-fixture-v1');
          res.end();
        });
      }}]
    });
    try {
      await server.listen();
      show(port);
      return;
    } catch (error) {
      await server.close();
      if (error.code !== 'EADDRINUSE' && !error.message.includes('already in use')) throw error;
      console.log('Port ' + port + ' is occupied.');
    }
  }
  throw new Error('Both supported ports are busy. Close one unused dashboard server and try again.');
}
await start();
