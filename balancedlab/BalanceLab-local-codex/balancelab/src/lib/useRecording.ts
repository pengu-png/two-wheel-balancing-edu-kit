import { useEffect, useRef, useState } from 'react';
import { TRIAL_SECONDS } from './education';
import type { Connection, Session, Telemetry } from './types';

export const MAX_RECORDING_SAMPLES = 12000;
export type RecordingMetadata = Pick<Session, 'pid' | 'mode' | 'kind' | 'protocol' | 'prediction'>;

/** Captures every incoming sample, independently of the display refresh rate. */
export function useRecording(mode: 'SIMULATION' | 'LIVE', status: Connection, sessionCount: number, notify: (message: string, error?: boolean) => void) {
  const [recording, setRecording] = useState(false);
  const recordingRef = useRef(false);
  const recordMeta = useRef<RecordingMetadata | null>(null);
  const samples = useRef<Telemetry[]>([]);
  const releaseMarker = useRef<number | undefined>(undefined);
  const [releaseTimestamp, setReleaseTimestamp] = useState<number>();
  const startedAt = useRef(0);
  const [elapsed, setElapsed] = useState(0);
  const [pending, setPending] = useState<Session | null>(null);
  const [sessionName, setSessionName] = useState('');
  const [notes, setNotes] = useState('');

  function stopRecording() {
    if (!recordingRef.current || !recordMeta.current) return;
    recordingRef.current = false;
    setRecording(false);
    if (samples.current.length < 2) { notify('Recording needs at least two telemetry samples.', true); return; }
    const name = `${recordMeta.current.kind} · Run ${sessionCount + 1}`;
    setPending({ id: crypto.randomUUID(), name, date: new Date().toISOString(), ...recordMeta.current,
      completed: recordMeta.current.protocol === 'push-v1' && samples.current.at(-1)!.timestamp_ms - samples.current[0].timestamp_ms >= TRIAL_SECONDS * 1000,
      samples: [...samples.current], release_timestamp_ms: releaseMarker.current, notes: '' });
    setSessionName(name);
    setNotes('');
  }

  const stop = useRef(stopRecording);
  stop.current = stopRecording;
  useEffect(() => {
    if (mode === 'LIVE' && status !== 'Connected') stop.current();
  }, [mode, status]);
  useEffect(() => {
    const timer = setInterval(() => { if (recordingRef.current) setElapsed((Date.now() - startedAt.current) / 1000); }, 250);
    return () => clearInterval(timer);
  }, []);

  function begin(meta: RecordingMetadata) {
    if (recordingRef.current || pending) return false;
    samples.current = [];
    releaseMarker.current = undefined;
    setReleaseTimestamp(undefined);
    recordMeta.current = { ...meta, pid: { ...meta.pid } };
    recordingRef.current = true;
    setRecording(true);
    startedAt.current = Date.now();
    setElapsed(0);
    return true;
  }
  function onSample(data: Telemetry) {
    if (!recordingRef.current) return;
    samples.current.push({ ...data });
    if ((recordMeta.current?.protocol === 'push-v1' && data.timestamp_ms - samples.current[0].timestamp_ms >= TRIAL_SECONDS * 1000) || samples.current.length >= MAX_RECORDING_SAMPLES) stopRecording();
  }
  function markRelease() {
    const sample = samples.current.at(-1);
    if (!recordingRef.current || recordMeta.current?.protocol || releaseMarker.current !== undefined) return;
    if (!sample) { notify('Wait for the first recorded sample.', true); return; }
    releaseMarker.current = sample.timestamp_ms;
    setReleaseTimestamp(sample.timestamp_ms);
  }
  function interruptTrial() {
    if (!recordingRef.current || recordMeta.current?.protocol !== 'push-v1') return;
    recordMeta.current.protocol = undefined;
    stopRecording();
  }
  return { markRelease, releaseTimestamp, recording, recordingRef, recordMeta, elapsed, pending, setPending, sessionName, setSessionName, notes, setNotes, begin, onSample, stopRecording, interruptTrial };
}
