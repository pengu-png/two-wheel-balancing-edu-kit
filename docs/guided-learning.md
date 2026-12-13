# Milestone 5 · Can a robot catch itself?

## Lesson 01

Choose Simulation, open Guided Learning and select Start lesson. The First lesson tab also opens the activity.

1. Predict the motion of a body leaning 8° from vertical. Release the robot with zero commanded torque. The estimated model reaches its 40° fall boundary after 0.24 s.
2. Choose Kp of 20, 32 or 48. Run P control. Ki and Kd remain zero. Each trial starts from the same lean at rest. Use the sample sliders to inspect time, tilt and angular velocity. The horizontal axes end at the fall boundary or four seconds, whichever comes first.
3. Select Inspect first crossing to find the first sampled angle at or below zero. Inspect the rate, then explain why the body keeps moving. An incorrect answer gives a hint. Students can complete the lesson even if the initial prediction was wrong.

The follow-up Challenges page uses the workspace model and applied gains. Lesson settings never transfer to that page.

## Evaluation and architecture

The simulator calculates at 200 Hz. The plot includes the initial condition, every fourth step and any intervening fall. The existing trialMetrics function counts target crossings outside a ±0.5° deadband. Recovery requires a final uninterrupted two seconds within ±2° and ±3°/s. The crossing inspection button selects a sample and does not interpolate an exact zero. The lesson asks about oscillation only when the measured trace has multiple crossings, no fall and no sustained recovery.

The calculation creates a separate, short-lived [pendulum](physics.md) with fixed estimates. It has no transport, timer, PID write or recording subscription. Changing sections retains the shared dashboard lifecycle. A bench selection blocks lesson experiments. The header recorder captures the workspace as usual. Lesson traces are recomputed from choices and never enter the saved experiment collection.

The browser key `balancelab.lesson.pendulum-v1.proportional.v1` stores the prediction after release, the last tested gain and successful completion. An unsubmitted selection or slider position is temporary. Unavailable storage or malformed progress triggers a warning and in-memory fallback. Update the version if the model or scoring changes. There is no account, cloud sync or physical hardware assessment.

## Coverage

Regression checks exercise repeatability, the fall boundary, all three gains, keyboard inspection, hints, completion, reload, malformed progress and bench gating. Browser coverage includes desktop, tablet and mobile.
## Lessons 02–04

In Simulation, choose a numbered lesson under Guided Learning. Predict the result, select gains, run a comparison and answer the question using the reference and trial plots. Progress is browser-local per topic. The last submitted gains and completed assessment persist on reload. Additional trials preserve earned completion.

- **Derivative damping** starts at Kp 32 and Ki 0. Choose Kd 1, 2 or 4 and reduce upright crossings over four seconds.
- **Integral correction** starts at Kp 32 and Kd 4. Choose Ki 2, 4 or 8 and reduce the mean absolute pitch of the last 50 samples.
- **PID tuning** offers independent gain selections. Finish eight seconds with RMS tilt at most 1.2° and final-second mean absolute pitch at most 0.1°. Try Kp 32, Ki 8 and Kd 4. A fall fails the trial.

Both eight-second activities use zero rolling drag and a fixed −2 percentage point offset before drive saturation. This produces a reproducible persistent error for the integral term. The activity thresholds and gain choices are educational estimates. All three exercises use the 8° starting lean, 200 Hz physics and 50 Hz plot samples. The final-second measurement excludes the sample exactly one second before the end. The same crossing and fall rules apply as in Lesson 01.
