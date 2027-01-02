import { useCallback, useEffect, useRef, useState } from 'react';
import { SimulationProvider, WebSocketProvider, type DataProvider } from './providers';
import { DEFAULT_PID, type Command, type Connection, type PID, type Telemetry } from './types';
export function useRobot(mode: 'SIMULATION' | 'LIVE', url: string, readOnly = false) {
  const [data, setData] = useState<Telemetry | null>(null); const [history, setHistory] = useState<Telemetry[]>([]);
  const [status, setStatus] = useState<Connection>('Connecting'); const [applied, setApplied] = useState<PID | null>(DEFAULT_PID);
  const provider = useRef<DataProvider | null>(null); const onSample = useRef<(d: Telemetry) => void>(() => {});
  const [reconnect, setReconnect] = useState(0);
  const sourceKey = `${mode}|${url}|${readOnly}|${reconnect}`;
  const activeSource = useRef('');
  useEffect(() => {
    activeSource.current = sourceKey;
    setData(null); setHistory([]); setStatus('Connecting'); setApplied(mode === 'SIMULATION' ? { ...DEFAULT_PID } : null);
    const p = mode === 'SIMULATION' ? new SimulationProvider() : new WebSocketProvider(url); provider.current = p;
    let latest: Telemetry | null = null; const buffer: Telemetry[] = [];
    p.connect(d => { latest = d; buffer.push(d); if (buffer.length > 1200) buffer.shift(); onSample.current(d); }, setStatus);
    const refresh = setInterval(() => { if (latest) { setData(latest); setHistory([...buffer]); } }, 100);
    return () => { p.close(); clearInterval(refresh); };
  }, [mode, url, readOnly, reconnect]);
  const command = useCallback(async (action: Command | 'trial', payload?: PID) => {
    if (readOnly) throw new Error('The ESP32 bench connection is read-only.');
    if ((activeSource.current !== sourceKey || status !== 'Connected') && action !== 'estop') throw new Error('Fresh telemetry is required for this action.');
    const current=provider.current;
    if(!current) throw new Error('No robot data provider is active.');
    try {
      if (action === 'trial') {
        if (!(current instanceof WebSocketProvider)) throw new Error('Live fixture required.');
        await current.startTrial();
      } else await current.command(action, payload);
    } catch (error) {
      // A lost acknowledgement leaves the device's gain state uncertain.
      if (mode === 'LIVE' && action === 'pid' && current === provider.current &&
          error instanceof Error && error.message === 'No firmware acknowledgement received.') setApplied(null);
      throw error;
    }
    if(current!==provider.current) throw new Error('The data source changed before this command completed.');
    if (action === 'pid' && payload) setApplied({ ...payload });
  }, [status,sourceKey,readOnly,mode]);
  const matches=activeSource.current===sourceKey;
  return { data:matches?data:null, history:matches?history:[], status:matches?status:'Connecting' as Connection, applied:matches?applied:null, command, onSample, reconnect: () => setReconnect(n => n + 1) };
}
