# BalanceLab architecture

BalanceLab is a static, browser-local React application. Play, Learn and Engineer are presentations of one robot lifecycle; changing presentation must not reconnect the provider, reset PID gains or interrupt a recording. No backend or runtime cloud service is required.

```mermaid
flowchart TD
  UI[Play / Learn / Engineer] --> App[App: navigation and composition]
  App --> Commands[useRobotCommands: validation, confirmation and progress]
  App --> Recording[useRecording: incoming samples and pending sessions]
  Commands --> Robot[One useRobot lifecycle]
  Robot --> Simulation[SimulationProvider]
  Robot --> Live[WebSocketProvider]
  Live <--> ESP[ESP32: external firmware, unverified]
  Robot --> Display[10 Hz display / charts / SVG attitude view]
  Robot --> Recording
  Recording --> Storage[Session validation / localStorage / exports]
  Recording --> Education[Documented metrics and comparison eligibility]
```

## Responsibilities and invariants

- `App.tsx` owns navigation, presentation mode, source/endpoint selection, draft gains, configured gain ranges and saved-session UI. It composes reusable components and the hooks.
- `useRobot` owns provider lifetime, connection state, acknowledged applied gains and the 1,200-sample display buffer. Its 100 ms display refresh is independent of recording.
- `useRobotCommands` validates PID commands, enforces Simulation-only pushes and challenge locks, confirms live Apply/Arm/Start/Reset, and tracks outstanding commands. Stop/Disarm/Emergency Stop do not wait for confirmation. Emergency Stop cancels pending confirmation. A safety request immediately interrupts a challenge even when transport fails. Challenge setup uses the same command-progress tracking and is cancelled by a safety request.
- `useRecording` captures incoming samples directly, stops at 12,000 samples or the challenge's 12-second telemetry interval, stops live recordings on stale/disconnected data, and retains pending data until saved or explicitly closed. At 20 Hz the sample cap is approximately ten minutes; faster live telemetry reaches it sooner.
- `education.ts` defines measurement rules. Completed, comparable `push-v1` Simulation trials alone qualify for improvement claims. General settling time and overshoot remain N/A.
- `storage.ts` uses the existing `balancelab.sessions.v1` key and accepts legacy sessions without optional educational fields. It validates stored records before rendering. Malformed records, duplicate IDs or unreadable storage produce a visible warning; storage updates are blocked rather than replacing unreadable data. The original JSON can be backed up when readable. Pending recordings remain exportable after a save failure.

The simulator is illustrative, with 200 Hz integration and 20 Hz telemetry. The SVG view shows measured/simulated attitude, not measured position. Firmware owns real-time balancing and independent safety. The browser owns teaching, visualization, command requests and recordings.

## Verification and delivery

Run `npm ci`, `npm test`, `npm run lint`, `npm run build`, then `npm run test:browser` in the existing application directory. Install the browser once with `npx playwright install chromium` (Linux CI uses `--with-deps`). Browser tests use production preview on `127.0.0.1:4175`, isolated contexts and mocked live WebSockets. They do not connect to a robot. See [development.md](development.md) for environment and verification evidence and [firmware-integration.md](firmware-integration.md) for the user-supplied ESP32-S3/MPU6050/MDD3A/motor inventory and remaining hardware gate.

Development-only dependencies add ESLint with TypeScript recommended rules and React hook-order checks, plus Playwright for actual browser workflows, downloads and layout evidence. No runtime dependency is added. The baseline lint intentionally excludes compiler-oriented React rules and exhaustive dependency enforcement; hook-order lint is not a full hooks audit. Setup follows the official [TypeScript ESLint guide](https://typescript-eslint.io/getting-started/) and [Playwright web-server guide](https://playwright.dev/docs/test-webserver).

Preserve both Git histories and the current folder structure. CI activation requires an authorized push and an observed hosted run. History consolidation, deployment, cross-device sync, position control and simulator calibration remain separate work.
