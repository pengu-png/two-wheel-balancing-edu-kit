import { Pendulum, defaults } from './physics';
import { trialMetrics } from './education';
import type { PID, Telemetry } from './types';

export const lessons = {
  damping: {
    title: '02 · Derivative damping',
    question: 'What happens to the number of upright crossings when Kd increases from zero?',
    options: ['Fewer crossings', 'More crossings', 'The same number'],
    explanation: 'Derivative control responds to angular velocity. As the body swings back, the derivative term opposes the swing.',
    check: 'Which signal lets the controller react as the body passes upright?',
    answers: ['Accumulated tilt', 'Angular velocity'],
    correct: 1,
    hint: 'Look at the angular velocity near the first crossing on the reference trace.',
    initial: {kp:32,ki:0,kd:0},
    choices: {kd:[1,2,4]},
  },
  integral: {
    title: '03 · Integral correction',
    question: 'How will adding Ki change the average absolute tilt in the last second?',
    options: ['It will increase', 'It will decrease', 'It will stay the same'],
    explanation: 'A persistent tilt builds up an integral correction. This lets the controller compensate for a constant drive offset even as the tilt approaches zero.',
    check: 'What can keep supplying correction when both tilt and rotation approach zero?',
    answers: ['The stored integral', 'The current tilt alone'],
    correct: 0,
    hint: 'Which term remembers past error?',
    initial: {kp:32,ki:0,kd:4},
    choices: {ki:[2,4,8]},
  },
  tuning: {
    title: '04 · PID tuning',
    question: 'Which change do you expect to help most with the sustained offset?',
    options: ['Increase Kp', 'Increase Ki', 'Increase Kd'],
    explanation: 'The RMS error includes the initial swing. The final second reveals any remaining bias. Change one gain at a time and check both measurements.',
    check: 'Which evidence shows that you met both tuning goals?',
    answers: ['The final sample is near zero', 'Both error measurements meet their limits'],
    correct: 1,
    hint: 'A single sample can be near zero during a large swing.',
    initial: {kp:32,ki:0,kd:4},
    choices: {kp:[24,32,40],ki:[0,4,8],kd:[1,2,4,8]},
  },
};
export type Topic = keyof typeof lessons;
export const topics = Object.keys(lessons) as Topic[];
export const terms = ['kp','ki','kd'] as const;

export function simulateLesson(topic:Topic,pid:PID) {
  const biased = topic !== 'damping';
  const plant = new Pendulum(biased ? {...defaults,drag:0} : defaults);
  const samples:Telemetry[] = [];
  const steps = biased ? 1600 : 800;
  for (let i=0;i<=steps;i++) {
    if (i) plant.step(pid,biased ? -2 : 0);
    if (i%4===0 || plant.fallen) samples.push({
      ...plant.sample(), type:'telemetry', timestamp_ms:i*5, target_deg:0,
      state:plant.fallen?'FALLEN':'BALANCING',
    });
    if (plant.fallen) break;
  }
  const metrics = trialMetrics(samples);
  if (!metrics) throw Error('Invalid lesson measurements');
  const tail = samples.slice(-50);
  const error = tail.reduce((sum,s)=>sum+Math.abs(s.angle_deg),0)/tail.length;
  return {kp:pid.kp,pid,metrics,error,samples,fallen:plant.fallen};
}
type Result = ReturnType<typeof simulateLesson>;
export function meetsGoal(topic:Topic,base:Result,run:Result) {
  if (run.fallen) return false;
  if (topic==='damping') return run.metrics.crossings < base.metrics.crossings;
  if (topic==='integral') return run.error < base.error;
  return run.metrics.rms <= 1.2 && run.error <= .1;
}

export type Progress = { prediction?:string; pid?:PID; complete?:boolean };
export function storageKey(topic:Topic) {
  return 'balancelab.lesson.pendulum-v1.'+topic+'.v1';
}
export function loadProgress(topic:Topic):{progress:Progress; warning:boolean} {
  try {
    const raw = localStorage.getItem(storageKey(topic));
    if (raw===null) return {progress:{},warning:false};
    const value = JSON.parse(raw);
    const lesson = lessons[topic];
    const choices:Partial<Record<keyof PID,number[]>> = lesson.choices;
    if (value && lesson.options.includes(value.prediction) &&
      (value.pid===undefined || (value.pid && terms.every(k=>
        (choices[k] ?? [lesson.initial[k]]).includes(value.pid[k])))) &&
      (value.complete===undefined || (value.complete===true && value.pid))) {
      return {progress:value,warning:false};
    }
  } catch { /* Keep the original value available for recovery. */ }
  return {progress:{},warning:true};
}
