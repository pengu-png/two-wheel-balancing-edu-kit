import { useEffect, useRef, useState } from 'react';
import { validPID } from './education';
import type { Command, GainRanges, PID } from './types';

type Confirmation = { action: Command; payload?: PID; resolve: (ok: boolean) => void };
type Options = {
  mode: 'SIMULATION' | 'LIVE'; readOnly?: boolean; ranges: GainRanges;
  command: (action: Command, payload?: PID) => Promise<void>;
  isRecording: () => boolean; isTrial: () => boolean; interruptTrial: () => void;
  notify: (message: string, error?: boolean) => void;
};

export function useRobotCommands(options: Options) {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const confirmationRef = useRef<Confirmation | null>(null);
  const pending = useRef(0);
  const sequenceGeneration = useRef(0);
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; confirmationRef.current?.resolve(false); confirmationRef.current = null; };
  }, []);

  function cancelConfirmation() {
    confirmationRef.current?.resolve(false);
    confirmationRef.current = null;
    setConfirmation(null);
  }
  async function execute(action: Command, payload?: PID): Promise<boolean> {
    if (action === 'pid' && (!payload || !validPID(payload, options.ranges) || options.isRecording())) {
      options.notify('Use gains within the configured limits and stop recording before applying.', true); return false;
    }
    if (action === 'disturb' && options.mode !== 'SIMULATION') { options.notify('Pushes are available only in Simulation.', true); return false; }
    const safety = ['estop', 'stop', 'disarm'].includes(action);
    if (options.isTrial() && !safety) { options.notify('Let this 12-second test finish. Safety stop remains available.', true); return false; }
    if (pending.current && !safety) return false;
    // End a trial immediately, even if the safety command is rejected or times out.
    if (safety) { sequenceGeneration.current++; options.interruptTrial(); }
    pending.current++;
    setBusy(true);
    try {
      await options.command(action, payload);
      options.notify(action === 'pid' ? 'PID parameters applied successfully.' : action === 'estop' ? 'Emergency stop acknowledged. Reset before rearming.' : `${({ arm: 'Robot armed', disarm: 'Robot disarmed', start: 'Control loop started', stop: 'Control loop stopped', reset: 'Controller state reset', disturb: 'A simulated push was applied. Watch the response' } as Record<string, string>)[action]}.`);
      return true;
    } catch (error) { options.notify(error instanceof Error ? error.message : 'Robot command failed.', true); return false; }
    finally { pending.current--; if (active.current) setBusy(pending.current > 0); }
  }
  async function act(action: Command, payload?: PID): Promise<boolean> {
    if (options.readOnly) {
      options.notify('Bench telemetry is read-only. Use the independent physical cutoff for a hardware stop.', true);
      return false;
    }
    if (action === 'estop') cancelConfirmation();
    if (options.mode === 'LIVE' && ['pid', 'arm', 'start', 'reset'].includes(action)) {
      if (confirmationRef.current || pending.current) return false;
      return new Promise<boolean>(resolve => {
        const next = { action, payload: payload ? { ...payload } : undefined, resolve };
        confirmationRef.current = next;
        setConfirmation(next);
      });
    }
    return execute(action, payload);
  }
  async function confirm() {
    const current = confirmationRef.current;
    if (!current) return;
    confirmationRef.current = null;
    setConfirmation(null);
    current.resolve(await execute(current.action, current.payload));
  }
  async function runSequence(actions: readonly Command[], onSuccess: () => void) {
    if (options.mode !== 'SIMULATION' || pending.current || confirmationRef.current) return false;
    const generation = sequenceGeneration.current;
    pending.current++;
    setBusy(true);
    try {
      for (const action of actions) {
        if (generation !== sequenceGeneration.current) return false;
        await options.command(action);
      }
      if (generation !== sequenceGeneration.current) return false;
      onSuccess();
      return true;
    } catch (error) { options.notify(error instanceof Error ? error.message : 'Challenge setup failed.', true); return false; }
    finally { pending.current--; if (active.current) setBusy(pending.current > 0); }
  }
  return { act, busy, runSequence, confirmation, cancelConfirmation, confirm };
}
