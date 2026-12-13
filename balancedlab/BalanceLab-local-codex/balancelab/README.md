# BalanceLab — Control System Trainer

A React + Vite + TypeScript dashboard for a two-wheel balancing robot. Tailwind CSS, Lucide icons, Recharts, and SVG assets are bundled locally. No runtime CDN, backend, or cloud API is required. Start in Simulation mode; all generated measurements are labeled as simulated.

## Run locally

Use Node.js 24.15+ in the 24.x LTS release line and npm. See LOCAL_SETUP.md for local Codex setup.

```sh
# From the outer two-wheel-balancing-edu-kit repository root:
cd balancedlab/BalanceLab-local-codex/balancelab
npm ci
npm run dev
```

Open the local URL Vite prints. `npm run build` type-checks and builds static assets into `dist/`. Serve that directory using any static server or the ESP32 filesystem/server. Ensure JavaScript and CSS MIME types are correct. The production frontend is about 232 KB gzipped; confirm space and transfer performance on your firmware. Relative asset URLs support static hosting.

`npm test` runs core calculation/provider tests and DOM integration tests. It covers mode access, shared PID state and provider continuity, digital-twin movement, recording and comparison, live confirmation/acknowledgement, emergency interruption, freshness, and measurement validity. DOM tests do not substitute for browser visual QA.

## C++ controller experiments

Choose Simulation, open Advanced Control and select **Cascaded**. Edit the C++17 function, press **Compile & Run**, then save the result. Clang loads on the first compilation from local build assets (about 104 MB). Serve the entire build including the compiler folder. See the [C++ simulation guide](../../../docs/control-studio.md).

## Experiment Library and Classroom

In Advanced Control, run a controller and save the result with a name. Open **Experiment Library** to reuse its expression, compare traces and export a report. The same library is reachable from **Real-time Telemetry → Studio experiments**. See the [experiment guide](../../../docs/experiment-library.md).

Build the application with `npm run build`. Start `npm run virtual` and `npm run classroom` in two terminals, then open `http://127.0.0.1:8080/classroom`. See the [classroom setup](../../../docs/classroom.md) for LAN hosting and physical bench options.

## Guided Learning

Choose Simulation, then **Guided Learning → Start lesson**. Predict what happens when the robot is released, choose Kp, and inspect the first upright crossing. The lesson stores progress locally and uses a separate, repeatable calculation with estimated defaults. The workspace recorder continues to track the selected dashboard source. Continue with derivative damping, integral correction and PID tuning using the Guided Learning tabs. Each completed activity receives a check mark in Lessons 2–4. See [the lesson guide](../../../docs/guided-learning.md).

## Simulation physics

Select **Settings → Simulation → Simulation physics**. Edit estimated parameters, choose **Apply physics**, then watch axle position, speed and torque in Overview. Applying restarts the motion and clears the trace while preserving gains and the controller latch. Use Guided Learning challenges for a repeatable push. Recordings include the model settings. See [the model and experiments](../../../docs/physics.md).

## Virtual Robot

From this app folder run `npm run virtual` in one terminal and `npm run dev` in another. Open the local dashboard, select **Settings → Virtual Robot**, then try `loss` and `normal` in the server terminal. Stop the emulator with Ctrl+C before browser tests. See the [IoT lab guide](../../../docs/virtual-robot.md).

## Explore

- **Overview** centers the SVG robot and shows source, tilt, pack voltage and recent lean variation. In Simulation, edit PID gains, apply them explicitly and try a bounded push.
- **Real-time Telemetry** includes the angle response, signed commanded PWM, battery voltage and measured loop frequency when supplied. Simulation also offers PID presets and experiment guides. Recordings retains comparison plots, metrics and CSV/text export.
- **Guided Learning** collects the existing PID explanations, short prediction-and-push challenges and student results. The full lesson sequence is a later milestone.
- **Advanced Control** opens the [Control Studio](../../../docs/control-studio.md). Select Simulation, edit a P, PD or PID expression and press Run. Use Export run to keep the comparison as JSON.
- **Settings** selects Simulation, Live bench or Mock bench and configures the WebSocket endpoint and PID ranges. Settings and gains reset on reload. Saved experiments persist in the current browser origin.

One robot provider, PID draft and recording pipeline serve all four sections. Changing sections keeps the current source, telemetry history, gains and recording. The chart can be paused independently. Recordings are capped at 12,000 samples. Simulation recordings require applied gains. Bench observations require fresh Live bench telemetry. Unreadable or quota-limited storage preserves recovery and export paths. General settling time and overshoot remain N/A because these captures lack a defined reference-step test.

### Connection and BalanceGuard

The persistent header identifies the source and freshness and opens BalanceGuard on every page. **Simulation** runs the educational PID model and exposes the simulated emergency stop. **Live bench** reads ESP32 telemetry without sending commands. **Mock bench** cycles labeled scripted readings locally.

BalanceGuard displays controller state, left and right commanded PWM, and physical motor supply separately. A BOOT pulse can show signed PWM with the controller reporting `DISARMED`. Physical motor supply displays **Unknown**. Arm, start, PID Apply and software emergency stop are unavailable for the live and mock bench sources. Live bench observations record with an unknown PID configuration. Mock bench stays read-only and serves as a visual demo.

### Record a live bench observation

With **Settings → Live bench** connected, select **Record** in the top bar. Navigate as needed, then select **Stop recording** and save the observation or export the CSV. Saved observations appear in **Real-time Telemetry → Recordings** with their source, sample count, stop reason and unknown PID. The text summary also includes the WebSocket origin and device timestamp range. Blank CSV cells represent unavailable telemetry fields.

Stale telemetry, a disconnected socket, a backwards device timestamp or the sample limit ends the capture. If at least one frame arrived, the app keeps it available to save or export. Use **Save & reconnect** in Settings and start a new observation once fresh data returns. Existing simulation recordings remain readable. See [Milestone 2](../../../docs/frontend-milestone-2.md) for storage compatibility and verification.

## ESP32 WebSocket integration

The shared schema is in `src/lib/types.ts`. Add or map firmware telemetry in `parseTelemetry` inside `src/lib/providers.ts`; implement protocol changes in `WebSocketProvider`. `src/lib/useRobot.ts` selects the provider and separates the 10 Hz React display from incoming telemetry. History retains up to 1,200 samples. The simulator sends at 20 Hz and integrates at 200 Hz.

Required incoming fields:

```json
{"type":"telemetry","timestamp_ms":123456,"angle_deg":2.4,"target_deg":0}
```

Optional fields: `angular_velocity_dps`, `motor_left_pct`, `motor_right_pct`, `battery_voltage`, `control_hz`, and `state`. Recognized states are `BALANCING`, `ARMED`, `DISARMED`, `STOPPED`, `FALLEN`, `ESTOP`. Missing optional readings display as unavailable. The firmware should send monotonically increasing timestamps during a connection and publish its actual controller state. Two seconds without valid telemetry is stale. Opening a socket alone does not count as fresh telemetry. The Live bench profile keeps applied PID unknown.

The transport retains the command contract for future verified firmware. The current UI uses the read-only Live bench profile. The command envelope is shown below.

```json
{"type":"command","id":1,"action":"pid","parameters":{"kp":32,"ki":0.8,"kd":4.2}}
```

Actions: `pid`, `arm`, `disarm`, `start`, `stop`, `estop`, `reset`. `disturb` is simulation-only in the UI. A successful command must return:

```json
{"type":"ack","id":1,"ok":true}
```

Failures return `{"type":"ack","id":1,"ok":false,"error":"Reason"}`. The frontend times out after four seconds and does not mark new gains applied without success. Fresh telemetry drives the displayed controller state. These transport rules are covered by provider tests.

An HTTPS-hosted page requires a secure WSS endpoint. For a typical ESP32 `ws://192.168.x.x/ws`, run the frontend locally over HTTP on the same network. Device reachability, TLS, browser local-network permissions and firmware security are deployment responsibilities.

Independent physical safety mechanisms and firmware watchdogs are required for real hardware. A browser emergency-stop control cannot guarantee stopping across a lost network connection.

## Source organization

- `src/components/`: robot visualizer, reusable response chart and PID control panel.
- `src/lib/providers.ts`: simulation and WebSocket transport.
- `src/lib/useRobot.ts`: provider lifecycle and telemetry display buffer.
- `src/lib/useRecording.ts`: incoming-sample capture, completion/interruption and pending recordings.
- `src/lib/useRobotCommands.ts`: shared gain validation, live confirmation, command progress and challenge setup.
- `src/lib/storage.ts`: browser session storage, metrics and exports.
- `src/App.tsx`: navigation, page layouts and shared hook composition.
- `src/styles.css`: responsive design, dark palette and reduced-motion support.

## Learning and PID controls

Overview uses friendly labels and a shared digital twin. Guided Learning adds engineering terminology and predictions. Real-time Telemetry exposes engineering units and full recording review. The tutorial can be skipped or replayed. Stored sessions retain their original format.

Friendly controls use the real configurable gain values: Balance Strength = Kp, Long-term Correction = Ki, Wobble Control = Kd. All Apply paths validate the same configured limits. Changing a limit does not send a command or silently alter a gain; a value outside the new range must be adjusted before applying. Defaults are educational examples, not safe hardware calibration limits.

### Documented feedback

`src/lib/education.ts` is the shared measurement/summary module:

- Balancing: firmware/simulator state BALANCING, absolute angle error ≤2°, and measured absolute angular velocity ≤3°/s.
- Recovering: the robot is balancing and its angle is moving toward the current target (error × angular velocity <0).
- Wobble: population standard deviation of sampled angle error in the latest 3 seconds. Requires at least 10 samples and 1 second of coverage. Low <0.5°, Moderate <2°, High ≥2°. Low variation alone does not prove good balance; a persistent lean can have low variation.
- Missing velocity does not imply zero velocity. Stale/disconnected data never produces a stable-state message. Historical graphs are explicitly identified when current telemetry is unavailable.

The graph’s ±2° band is only a near-target visual aid, displayed for a constant target. A band crossing alone is not a settling claim. The biggest-lean marker uses the actual visible data window. Concept-card sketches are labeled illustrative, not live data. Comparison overlays use actual relative sample timestamps instead of assuming uniform sample spacing.

### Reproducible short challenges

The three current challenges all use the same **push-v1** Simulation protocol: preserve applied gains, reset controller/integral state, arm, start (initial simulated lean 6°), and add the existing bounded +8° / +3°/s simulated nudge. Capture 12 seconds from the first received sample (normally 241 samples at 20 Hz). This uses the existing provider and recording pipeline. It sends no physical push command. Applied gains stay locked during a test. Safety stop/disarm remain available and end the test as incomplete. Students can save their prediction and add a reflection in the existing save dialog.

A student comparison makes improvement claims only when model versions and parameters match and both sessions are completed push-v1 Simulation tests, cover 12–12.25 seconds, have initial errors within 0.5° and the same constant target. Samples must be strictly ordered with no gap above 250 ms. Other sessions still show their traces and measurements, but do not receive a better-or-worse explanation.

- **Return near target:** first sample of the final uninterrupted interval lasting at least 2 seconds within ±2° error and ±3°/s, while BALANCING. Missing motion or no sustained return produces N/A. This is a defined learning measure, separate from the Engineer table’s unsupported general settling-time/overshoot fields.
- **Target crossings:** count side-to-side error sign changes outside a ±0.5° deadband. This is an oscillation clue under the same test conditions, not an arbitrary score.
- **Biggest lean:** maximum absolute angle error in the recording.

“Reach the Finish Line” is a future-feature explanation only. No position measurements, wheel encoder integration or autonomous travel are fabricated. Extending the typed telemetry contract/provider later can add these capabilities without creating another control system.

### Learning components

New components include `LearningModeSelector`, `StudentDashboard`, `StudentControls`, `LearningCards`, `GraphExplorer`, `MiniChallenges`, `StudentResults`, `Walkthrough` and `AccessibleDialog`. The original `RobotVisualizer`, `RealtimeChart`, `PIDControlPanel`, `useRobot`, simulator and WebSocket envelope remain shared. `student.css` scopes the light design to Play/Learn; Shared light design tokens and shell styles are in `foundation.css`. Dialogs support Escape, keyboard focus containment and focus restoration. The persistent header keeps BalanceGuard and the simulated emergency stop accessible. Reduced-motion preferences apply to transitions and scrolling.

## Historical verification

Local verification on 2026-11-17 passed: locked dependency installation, 13 core/provider/education tests, 4 DOM integration tests, and the production type-check/build. Play, Learn and Engineer overview layouts were inspected in a browser at 1440×900 and 768×1024. Explicit PID application, gain continuity across modes, and digital-twin response to a simulated push were exercised. No browser console warnings/errors were captured in those flows. The original baseline had no lint script; the architecture improvements below add lint and browser checks.

Real ESP32 networking, firmware and physical safety remain unverified. Other pages, full keyboard/accessibility behavior, real tablet touch input, download contents and production preview still need manual checks. See the outer repository's [development report](../../../docs/development.md) and [roadmap](../../../docs/roadmap.md) for the full baseline and planned work. Use Git from that outer root: this imported application retains a separate nested Git history.

## Architecture improvements (2026-11-17)

See the outer [architecture guide](../../../docs/architecture.md), [current verification report](../../../docs/development.md#architecture-improvement-verification-2026-11-17) and [firmware readiness checklist](../../../docs/firmware-integration.md). The protocol and browser session key remain unchanged. Development-only lint and Chromium browser-test dependencies add no runtime cloud requirement.

After `npm ci`, run:

```sh
npm test
npm run lint
npm run build
npx playwright install chromium
npm run test:browser
```

Browser tests start production preview on loopback port 4175 using isolated storage. Current results are recorded in [Milestone 1](../../../docs/frontend-milestone-1.md).
