import { compileLaw } from './controlLaw';
import { Pendulum } from './physics';
import { DEFAULT_PID, type Telemetry } from './types';

export const templates = {
  P:'0.12 * 32 * pitch',
  PD:'0.12 * 32 * pitch\n+ 0.08 * 4.2 * rate',
  PID:'0.12 * 32 * pitch\n+ 0.08 * 4.2 * rate\n+ 0.08 * 0.8 * integral',
};
export const scenario = 'pendulum-v1 / push-2s-v1 / expression-v1';
export const duration = 6000;

function sample(plant:Pendulum,ms:number):Telemetry {
  return {type:'telemetry',timestamp_ms:ms,target_deg:0,control_hz:200,
    state:plant.fallen?'FALLEN':'BALANCING',...plant.sample()};
}

export function createRun(source:string, compiled?:ReturnType<typeof compileLaw>) {
  const law = compiled ?? compileLaw(source);
  const language = compiled ? 'cpp17' as const : 'expression' as const;
  const candidate = new Pendulum();
  const baseline = new Pendulum();
  let ms = 0;
  const trial = [sample(candidate,0)];
  const reference = [sample(baseline,0)];
  let limited = 0;
  let failed = false;

  function snapshot() {
    return {scenario,source,language,baselinePID:DEFAULT_PID,parameters:candidate.parameters,ms,limited,fallen:candidate.fallen,trial:[...trial],reference:[...reference]};
  }
  function advance() {
    if (failed) throw Error('Restart the failed trial.');
    // Twenty 5 ms steps per display refresh. End both traces together on a fall.
    for (let i=0;i<20 && ms<duration && !candidate.fallen;i++) {
      failed = true;
      if (ms===2000) {
        candidate.push();
        baseline.push();
        if (candidate.fallen) {
          trial[trial.length-1] = sample(candidate,ms);
          reference[reference.length-1] = sample(baseline,ms);
          failed = false;
          break;
        }
      }
      const request = law({pitch:candidate.pitch,rate:candidate.gyro,
        integral:candidate.accumulatedPitch,position:candidate.position,speed:candidate.speed,time:ms/1000});
      if (Math.abs(request)>100) limited++;
      candidate.applyDuty(request);
      baseline.step(DEFAULT_PID);
      ms+=5;
      if (ms%50===0 || candidate.fallen) {
        trial.push(sample(candidate,ms));
        reference.push(sample(baseline,ms));
      }
      failed = false;
    }
    return snapshot();
  }
  return {snapshot,advance};
}
export type Frame = ReturnType<ReturnType<typeof createRun>['snapshot']>;
