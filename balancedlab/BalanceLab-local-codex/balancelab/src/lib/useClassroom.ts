import { useEffect, useState } from 'react';
import { parseTelemetry } from './providers';
import type { Connection, Telemetry } from './types';

type Room = {device:string; source:'virtual'|'physical'; viewers:number; state:Connection};
const states = ['Connected','Connecting','Disconnected','Stale'];

export function useClassroom() {
  const [room,setRoom] = useState<Room|null>(null);
  const [connected,setConnected] = useState(false);
  const [fresh,setFresh] = useState(false);
  const [history,setHistory] = useState<Telemetry[]>([]);
  useEffect(()=>{
    let socket:WebSocket;
    let retry:ReturnType<typeof setTimeout>|undefined;
    let active = true;
    let last = -Infinity;
    function open() {
      const url = new URL('/observe',location.href);
      url.protocol = location.protocol==='https:'?'wss:':'ws:';
      socket = new WebSocket(url);
      socket.onopen = ()=>{if (active) setConnected(true);};
      socket.onmessage = ({data})=>{
        if (!active) return;
        try {
          const message = JSON.parse(data);
          if (message?.type==='room' && typeof message.device==='string' &&
              ['virtual','physical'].includes(message.source) && Number.isInteger(message.viewers) && states.includes(message.state)) {
            setRoom(message);
            if (message.state!=='Connected') {
              last = -Infinity;
              setFresh(false);
              if (message.state==='Disconnected') setHistory([]);
            }
            return;
          }
          const sample = parseTelemetry(message);
          if (!sample) return;
          last = performance.now();
          setFresh(true);
          setHistory(current=>{
            const previous = current.at(-1);
            if (previous && sample.timestamp_ms===previous.timestamp_ms) return current;
            if (previous && sample.timestamp_ms<previous.timestamp_ms) return [sample];
            return [...current.slice(-1199),sample];
          });
        } catch { /* Ignore unknown frames. */ }
      };
      socket.onclose = ()=>{
        if (!active) return;
        last = -Infinity;
        setConnected(false);
        setFresh(false);
        setHistory([]);
        retry = setTimeout(open,2000);
      };
    }
    open();
    const watch = setInterval(()=>{
      if (performance.now()-last>2000) setFresh(false);
    },250);
    return ()=>{
      active = false;
      clearInterval(watch);
      clearTimeout(retry);
      socket.close();
    };
  },[]);
  const status = !room ? connected?'Connecting':'Reconnecting' :
    !connected ? 'Reconnecting' : room.state==='Connected' && !fresh ? 'Stale' : room.state;
  return {room,status,history,sample:status==='Connected'?history.at(-1):undefined};
}
