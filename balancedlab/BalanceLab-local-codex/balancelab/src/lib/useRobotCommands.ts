import { useEffect, useRef, useState } from 'react';
import { validPID } from './education';
import type { Command, GainRanges, PID, Telemetry } from './types';

type RobotAction = Command | 'trial';
type Confirmation = { action: RobotAction; payload?: PID; resolve: (ok: boolean) => void };
type Options = {
  mode: 'SIMULATION' | 'LIVE'; readOnly?: boolean; ranges: GainRanges; data?: Telemetry | null;
  command: (action: RobotAction, payload?: PID) => Promise<void>;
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
  async function execute(action: RobotAction, payload?: PID): Promise<boolean> {
    const data = options.data;
    if (action === 'reset' && data?.fixture_phase && (!data.reset_ready || options.isRecording())) return false;
    if (action === 'zero' && (options.mode !== 'LIVE' || !data?.fixture_phase || data.state !== 'DISARMED' || options.isRecording())) return false;
    if (action === 'pid' && payload && options.mode === 'LIVE' && data?.fixture_phase &&
        (['kp','ki','kd'] as const).some(key => Math.abs(payload[key]*1000-Math.round(payload[key]*1000))>1e-6)) {
      options.notify('Live firmware accepts up to three decimal places.', true); return false;
    }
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
      options.notify(action === 'pid' ? 'PID parameters applied successfully.' : action === 'estop' ? 'Emergency stop acknowledged. Reset before rearming.' : `${({ trial: 'Start accepted. Waiting for stability checks', zero: 'Current angle set to 0°', arm: 'Robot armed', disarm: 'Robot disarmed', start: 'Control loop started', stop: 'Control loop stopped', reset: data?.fixture_phase ? 'Trial reset. Angle zero and PID retained. Robot disarmed' : 'Controller state reset', disturb: 'A simulated push was applied. Watch the response' } as Record<string, string>)[action]}.`);
      return true;
    } catch (error) { options.notify(error instanceof Error ? error.message : 'Robot command failed.', true); return false; }
    finally { pending.current--; if (active.current) setBusy(pending.current > 0); }
  }
  async function act(action: RobotAction, payload?: PID): Promise<boolean> {
    if (options.readOnly) {
      options.notify('Bench telemetry is read-only. Use the independent physical cutoff for a hardware stop.', true);
      return false;
    }
    if (action === 'estop') cancelConfirmation();
    if (options.mode === 'LIVE' && ['trial', 'zero', 'pid', 'arm', 'start', 'reset'].includes(action)) {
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
