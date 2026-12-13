import { useCallback, useEffect, useRef, useState } from 'react';
import { defaults, type Parameters } from './physics';
import { MockBenchProvider } from './mockBench';
import { SimulationProvider, WebSocketProvider, type DataProvider } from './providers';
import { virtualUrl, DEFAULT_PID, type Command, type Connection, type PID, type Telemetry, type Source } from './types';
export function useRobot(mode: Source, url: string) {
  const [parameters, setParameters] = useState(defaults);
  const settings = useRef(defaults);
  const clearTrace = useRef(() => {});
  function configure(next:Parameters) {
    if (mode !== 'SIMULATION' || !(provider.current instanceof SimulationProvider)) return;
    provider.current.configure(next);
    settings.current = next;
    setParameters(next);
    clearTrace.current();
  }
  const [data, setData] = useState<Telemetry | null>(null); const [history, setHistory] = useState<Telemetry[]>([]);
  const [status, setStatus] = useState<Connection>('Connecting'); const [applied, setApplied] = useState<PID | null>(DEFAULT_PID);
  const provider = useRef<DataProvider | null>(null); const onSample = useRef<(d: Telemetry) => void>(() => {});
  const onConnection = useRef<(status: Connection) => void>(() => {});
  const [reconnect, setReconnect] = useState(0);
  const endpoint = mode === 'VIRTUAL' ? virtualUrl : mode === 'LIVE' ? url : '';
  const sourceKey = `${mode}|${endpoint}|${reconnect}`;
  const activeSource = useRef('');
  useEffect(() => {
    activeSource.current = sourceKey;
    setData(null); setHistory([]); setStatus('Connecting'); setApplied(mode === 'SIMULATION' ? { ...DEFAULT_PID } : null);
    const p = mode === 'SIMULATION' ? new SimulationProvider() : mode === 'MOCK' ? new MockBenchProvider() : new WebSocketProvider(endpoint, mode === 'VIRTUAL'); provider.current = p;
    let latest: Telemetry | null = null; const buffer: Telemetry[] = [];
    if (p instanceof SimulationProvider) p.configure(settings.current);
    clearTrace.current = () => { buffer.length = 0; latest = null; setHistory([]); setData(null); };
    let retry: ReturnType<typeof setTimeout> | undefined;
    p.connect(d => { latest = d; buffer.push(d); if (buffer.length > 1200) buffer.shift(); onSample.current(d); }, next => {
      onConnection.current(next);
      setStatus(next);
      if (mode === 'VIRTUAL' && next === 'Disconnected' && !retry) {
        retry = setTimeout(() => setReconnect(n => n + 1), 2000);
      }
    });
    const refresh = setInterval(() => { if (latest) { setData(latest); setHistory([...buffer]); } }, 100);
    return () => { clearTimeout(retry); p.close(); clearInterval(refresh); };
  }, [mode, endpoint, sourceKey]);
  const command = useCallback(async (action: Command, payload?: PID) => {
    if (mode !== 'SIMULATION') throw new Error('Bench monitoring is read-only.');
    if ((activeSource.current !== sourceKey || status !== 'Connected') && action !== 'estop') throw new Error('Fresh telemetry is required for this action.');
    const current=provider.current;
    if(!current) throw new Error('No robot data provider is active.');
    await current.command(action, payload);
    if(current!==provider.current) throw new Error('The data source changed before this command completed.');
    if (action === 'pid' && payload) setApplied({ ...payload });
  }, [status,sourceKey,mode]);
  const matches=activeSource.current===sourceKey;
  return { parameters, configure, data:matches?data:null, history:matches?history:[], status:matches?status:'Connecting' as Connection, applied:matches?applied:null, command, onSample, onConnection, reconnect: () => setReconnect(n => n + 1) };
}
