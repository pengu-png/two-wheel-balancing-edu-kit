import { useEffect, useRef, useState } from 'react';
import { TRIAL_SECONDS } from './education';
import { observationEndLabels, type BenchObservation, type Connection, type ObservationEnd, type PidSession, type Session, type Telemetry } from './types';

export const MAX_RECORDING_SAMPLES = 12000;
type PidRecording = Pick<PidSession, 'recordingType' | 'pid' | 'mode' | 'kind' | 'model' | 'protocol' | 'prediction'>;
type ObservationRecording = Pick<BenchObservation, 'recordingType' | 'pid' | 'mode' | 'kind' | 'endpointOrigin'>;
export type RecordingMetadata = PidRecording | ObservationRecording;

/** Captures every incoming sample, independently of the display refresh rate. */
export function useRecording(sessionCount: number, notify: (message: string, error?: boolean) => void) {
  const [recording, setRecording] = useState(false);
  const recordingRef = useRef(false);
  const recordMeta = useRef<RecordingMetadata | null>(null);
  const samples = useRef<Telemetry[]>([]);
  const startedAt = useRef(0);
  const [elapsed, setElapsed] = useState(0);
  const [pending, setPending] = useState<Session | null>(null);
  const [sessionName, setSessionName] = useState('');
  const [notes, setNotes] = useState('');

  function finishRecording(endedBy: ObservationEnd) {
    const meta = recordMeta.current;
    if (!recordingRef.current || !meta) return;
    recordingRef.current = false;
    setRecording(false);
    const observation = meta.recordingType === 'bench-observation';
    if (samples.current.length < (observation ? 1 : 2)) {
      notify(observation ? `${observationEndLabels[endedBy]}. No telemetry was captured.` : 'Recording needs at least two telemetry samples.', true);
      return;
    }
    const name = `${meta.kind} · Run ${sessionCount + 1}`;
    const details = { id: crypto.randomUUID(), name, date: new Date().toISOString(), samples: [...samples.current], notes: '' };
    if (observation) setPending({ ...details, ...meta, endedBy });
    else setPending({ ...details, ...meta,
      completed: meta.protocol === 'push-v1' && details.samples.at(-1)!.timestamp_ms - details.samples[0].timestamp_ms >= TRIAL_SECONDS * 1000 });
    setSessionName(name);
    setNotes('');
  }

  function stopRecording() { finishRecording('manual'); }

  function onConnection(status: Connection) {
    if (recordMeta.current?.recordingType !== 'bench-observation') return;
    if (status === 'Stale') finishRecording('stale');
    if (status === 'Disconnected' || status === 'Connecting') finishRecording('disconnected');
  }
  useEffect(() => {
    const timer = setInterval(() => { if (recordingRef.current) setElapsed((Date.now() - startedAt.current) / 1000); }, 250);
    return () => clearInterval(timer);
  }, []);

  function begin(meta: RecordingMetadata) {
    if (recordingRef.current || pending) return false;
    samples.current = [];
    recordMeta.current = meta.recordingType === 'bench-observation' ? { ...meta } : { ...meta, pid: { ...meta.pid } };
    recordingRef.current = true;
    setRecording(true);
    startedAt.current = Date.now();
    setElapsed(0);
    return true;
  }
  function onSample(data: Telemetry) {
    if (!recordingRef.current) return;
    const meta = recordMeta.current;
    if (meta?.recordingType === 'bench-observation') {
      const previous = samples.current.at(-1);
      if (previous && data.timestamp_ms < previous.timestamp_ms) {
        finishRecording('timestamp-reset');
        return;
      }
    }
    samples.current.push({ ...data });
    if (samples.current.length >= MAX_RECORDING_SAMPLES) finishRecording('sample-limit');
    else if (meta?.recordingType === undefined && meta?.protocol === 'push-v1' && data.timestamp_ms - samples.current[0].timestamp_ms >= TRIAL_SECONDS * 1000) stopRecording();
  }
  function interruptTrial() {
    if (!recordingRef.current || recordMeta.current?.recordingType !== undefined || recordMeta.current?.protocol !== 'push-v1') return;
    recordMeta.current.protocol = undefined;
    stopRecording();
  }
  return { recording, recordingRef, recordMeta, elapsed, pending, setPending, sessionName, setSessionName, notes, setNotes, begin, onSample, onConnection, stopRecording, interruptTrial };
}
