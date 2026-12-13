# Milestone 4 · Simulated two-wheel dynamics

## Lab exercise

1. Choose Simulation in Settings. Start with the estimated defaults. Use Overview to observe the difference between a small tilt and a stationary axle.
2. Run a Guided Learning challenge. Save it, repeat with identical gains and inspect the response. Reset restores the seed, integrator, motion and bias time.
3. Change open-circuit voltage to 10 V, apply physics and repeat. Export CSV to inspect torque, pitch and speed. Compare traces manually across plant settings. Automated better-or-worse feedback requires matching settings.
4. Try a nonzero deadband or pitch noise separately. The truth channel in the CSV distinguishes model motion from sensor noise.

Applying physics is Simulation-only and locked during recording. It clears history and resets motion, retaining PID settings and controller state. A latched fall or emergency stop still requires reset. Applied model values persist across sections in memory. Reloading restores estimates. Saved PID sessions include a versioned parameter string in the summary. Legacy sessions remain readable and compare only with matching legacy trials.

## Model assumptions

The shared TypeScript engine uses a planar, no-slip inverted pendulum. See the [MIT Underactuated Robotics cart-pole equations](https://underactuated.mit.edu/acrobot.html) for the coupled rigid-body formulation. Here pitch θ is measured from upright, positive forward. Axle position is x, body mass m, effective wheel mass b, centre height h, radius r, rolling drag c and body inertia about its centre J. Combined drive torque τ also acts on the body in the opposite direction.

    (b+m) x'' + mh cos(θ) θ'' = τ/r − c x' + mh sin(θ) θ'²
    mh cos(θ) x'' + (J+mh²) θ'' = mgh sin(θ) − τ

The simulator solves this system with a 5 ms midpoint step and holds torque across each step. Ten steps produce one frame. Time is model time and may run slower than wall time. The controller uses measured degrees and degrees per second with educational scalings of 0.12 Kp, 0.08 Ki and 0.08 Kd. The integral is clamped to ±15 degree-seconds and pauses when driving further into saturation. Above 40° absolute pitch the model freezes at the fall boundary and cuts simulated torque. Stopped states pause motion.

Duty is clamped to ±100%. After removing the symmetric deadband the remaining range maps linearly to signed fraction f. Terminal voltage is open circuit minus full-duty sag times |f|. Torque is the combined 12 V rating times f times terminal voltage / 12. Noise uses seed 42. Gyro bias increases linearly for up to 30 model seconds. The wheel marker follows x/r. Position is an ideal estimate. This is a pitch controller with no position feedback, wheel slip, motor speed curve, current dynamics, yaw or chassis impact model. Long travel and estimated gains cannot predict a particular build.

## Virtual Robot

In the emulator terminal enter `physics` for the same engine with default PID, an 8° startup lean and a push after 80 frames. Enter it again to repeat. Encoder estimates assume 600 ticks per revolution. The emulator remains read-only and independent of browser parameter edits. Its device timestamps track elapsed server time. The existing `normal` waveform remains available. No physical protocol changes.

## Numerical check

Starting at 6° then adding 8° and 3°/s with the default gains, 2,400 steps yielded the following results. RMS uses 240 samples at 50 ms through 12.00 s. The dashboard challenge instead times 12 seconds from the first captured sample.

| Open circuit | RMS pitch | Final pitch | Axle travel |
| --- | ---: | ---: | ---: |
| 11.8 V | 1.327° | 0.097° | 4.442 m |
| 10.0 V | 1.567° | 0.324° | 6.682 m |

All values are illustrative simulation outputs. Measure the assembled robot before using any parameters for physical design.
