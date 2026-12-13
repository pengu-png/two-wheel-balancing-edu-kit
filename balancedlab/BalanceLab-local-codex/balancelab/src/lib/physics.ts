import type { PID } from './types.ts';

// Estimated lab rig. Each row gives the label, lower bound, upper bound and input step.
export const limits = {
  mass: ['Body mass (kg)', .3, 2, .01],
  base: ['Effective wheel mass (kg)', .15, .8, .01],
  height: ['Centre above axle (m)', .06, .25, .001],
  radius: ['Wheel radius (m)', .02, .08, .001],
  inertia: ['Body inertia (kg·m²)', .002, .04, .001],
  drag: ['Rolling drag (N·s/m)', 0, 2, .01],
  torque: ['Combined torque at 12 V (N·m)', .05, .6, .01],
  voltage: ['Open circuit (V)', 9, 12.6, .1],
  sag: ['Full duty sag (V)', 0, 2, .1],
  deadband: ['Deadband (%)', 0, 20, .1],
  noise: ['Pitch noise (±°)', 0, 1, .01],
  drift: ['Gyro bias drift (°/s²)', 0, .2, .01],
} as const;
export type Parameters = Record<keyof typeof limits,number>;
export const keys = Object.keys(limits) as (keyof Parameters)[];
export const defaults: Parameters = {
  mass:.8, base:.3, height:.12, radius:.035, inertia:.006, drag:.1,
  torque:.23, voltage:11.8, sag:.6, deadband:0, noise:0, drift:0,
};
export function validate(p: Parameters) {
  return keys.every(k => Number.isFinite(p[k]) && p[k] >= limits[k][1] && p[k] <= limits[k][2]);
}

const dt = .005;
const rad = Math.PI / 180;
const clamp = (value:number, bound:number) => Math.max(-bound, Math.min(bound, value));
export function drive(request:number, p:Parameters) {
  const duty = clamp(request,100);
  const fraction = Math.sign(duty)*Math.max(0,Math.abs(duty)-p.deadband)/(100-p.deadband);
  const voltage = p.voltage - p.sag*Math.abs(fraction);
  return { duty, voltage, torque: p.torque*fraction*voltage/12 };
}

// Nonlinear, no-slip planar inverted pendulum. Positive pitch leans forward.
// Solve the coupled mass matrix for axle and body acceleration.
export function acceleration(p:Parameters, angle:number, rate:number, speed:number, torque:number) {
  const mass = p.base+p.mass;
  const lever = p.mass*p.height;
  const coupling = lever*Math.cos(angle);
  const inertia = p.inertia+lever*p.height;
  const force = torque/p.radius - p.drag*speed + lever*Math.sin(angle)*rate*rate;
  const moment = lever*9.81*Math.sin(angle) - torque;
  const determinant = mass*inertia-coupling*coupling;
  return { linear:(inertia*force-coupling*moment)/determinant,
    angular:(mass*moment-coupling*force)/determinant };
}

export class Pendulum {
  readonly parameters: Parameters;
  angle: number;
  rate = 0;
  position = 0;
  speed = 0;
  fallen = false;
  private integral = 0;
  private steps = 0;
  private seed = 42;
  private error = 0;
  private output: ReturnType<typeof drive>;

  constructor(p = defaults, degrees = 8) {
    if (!validate(p)) throw Error('Outside simulation limits');
    this.parameters = {...p};
    this.angle = degrees*rad;
    this.output = drive(0,p);
  }
  push() {
    this.angle += 8*rad;
    this.rate += 3*rad;
    this.checkFall();
  }
  private checkFall() {
    if (Math.abs(this.angle) >= 40*rad) {
      this.fallen = true;
      this.angle = clamp(this.angle,40*rad);
      this.rate = this.speed = 0;
    }
  }
  get pitch() { return this.angle/rad + this.error; }
  get gyro() { return this.rate/rad + this.parameters.drift*Math.min(30,this.steps*dt); }
  step(pid:PID, dutyBias = 0) {
    if (this.fallen) return;
    this.applyDuty(.12*pid.kp*this.pitch + .08*pid.kd*this.gyro + .08*pid.ki*this.integral, dutyBias);
  }

  get accumulatedPitch() { return this.integral; }

  applyDuty(request:number, dutyBias = 0) {
    if (this.fallen) return;
    if (!Number.isFinite(request)) throw Error('Motor request must be finite.');
    const p = this.parameters;
    if (Math.abs(request)<100 || request*this.pitch<0) this.integral = clamp(this.integral+this.pitch*dt,15);
    this.output = drive(request + dutyBias,p);
    // Explicit midpoint with zero-order hold on the actuator.
    const a = acceleration(p,this.angle,this.rate,this.speed,this.output.torque);
    const midRate = this.rate+a.angular*dt/2;
    const midSpeed = this.speed+a.linear*dt/2;
    const mid = acceleration(p,this.angle+this.rate*dt/2,midRate,midSpeed,this.output.torque);
    this.angle += dt*midRate;
    this.position += dt*midSpeed;
    this.rate += dt*mid.angular;
    this.speed += dt*mid.linear;
    this.steps++;
    this.seed = (Math.imul(1664525,this.seed)+1013904223) >>> 0;
    this.error = p.noise*(this.seed/2147483648-1);
    this.checkFall();
  }
  sample(enabled = true) {
    const {duty,voltage,torque} = enabled && !this.fallen ? this.output : drive(0,this.parameters);
    return {angle_deg:this.pitch, angular_velocity_dps:this.gyro, motor_left_pct:duty,
      motor_right_pct:duty, battery_voltage:voltage, position_m:this.position,
      wheel_rad:this.position/this.parameters.radius, speed_mps:enabled ? this.speed : 0, torque_nm:torque, true_angle_deg:this.angle/rad};
  }
}
