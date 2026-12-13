# BalanceLab roadmap

The revised Milestone 3 adds a [local Virtual Robot](virtual-robot.md) for IoT experiments. [Milestone 4](physics.md) adds the parameterized simulation and repeatable challenges. [Milestone 5](guided-learning.md) introduces the first complete Guided Learning lesson on instability and proportional control. Lessons 2–4 cover derivative damping, integral correction and PID tuning. [Milestone 6](control-studio.md) adds editable simulation expressions and PID comparison. The Studio also compiles five editable C++17 examples to WebAssembly for simulation. [Milestone 7](experiment-library.md) adds a saved Studio experiment library and reports. [Milestone 8](classroom.md) adds a read-only room and relay for one configured device. Physical ESP32 and classroom LAN acceptance remain open.

Status of earlier milestones reviewed on 2026-12-09. This tracks observed implementation rather than promising delivery dates. See [development.md](development.md) for verification evidence and workflow.

## Completed in the frontend

- [x] Local static React/TypeScript application with Vite, locked npm dependencies and loopback development/preview scripts.
- [x] Milestone 1 light shell with Overview, Real-time Telemetry, Guided Learning and Advanced Control. Navigation shares one provider, PID draft and recording state.
- [x] SVG robot attitude view driven by telemetry, charts, optional graph explanations and configurable viewing windows.
- [x] Illustrative PID simulation with bounded disturbance, controller states, fall handling and emergency reset/rearm behavior.
- [x] Draft/applied gain separation, friendly Kp/Ki/Kd labels, configurable limits, explicit validated Apply, and PID examples.
- [x] Five Engineer experiment guides; three standardized 12-second simulation challenges with predictions/reflections.
- [x] Recording, browser-local session storage, comparison traces, measured metrics, CSV/text export and interrupted-trial handling.
- [x] Measurement-based educational feedback and eligibility checks for before/after improvement claims.
- [x] Live WebSocket frontend adapter with typed telemetry, command IDs, acknowledgement handling, timeout/freshness states and confirmation flows (mock-tested; hardware not verified).
- [x] Onboarding, expandable visualizer, focus-handling dialogs and reduced-motion CSS (full accessibility audit remains outstanding).
- [x] Local baseline: 17 tests pass, production build passes, all three overview modes inspected at desktop/tablet viewports.
- [x] Repository/application instructions, root setup guidance, roadmap and generated-file/secret ignore rules.

## Planned, in priority order

- [x] Verify successful GitHub upload: `main` matches `f42a71f` and contains all 38 imported files as regular blobs.
- [ ] Configure durable Node 24 + npm and local Git author identity.
- [ ] Consolidate nested Git ownership without losing imported history; retain current folders until a reviewed migration is agreed.
- [x] Prepare pull-request CI for locked installation, tests and production build using the existing scripts.
- [ ] Review the workflow branch, commit/push on request, verify a hosted run and configure required-check enforcement.
- [x] Add a lightweight TypeScript/React lint configuration and script.
- [x] Add production Chromium regressions for mode/PID continuity, challenges, results, live Settings/confirmation, CSV/text downloads, tutorial keyboard flows, storage failures and desktop/tablet/mobile viewports.
- [ ] Extend full accessibility and browser coverage to all PID Studio/settings controls and physical touch devices.
- [x] Validate Milestone 1 desktop, tablet and mobile layouts with persistent BalanceGuard and explicit Simulation, Mock bench and Live bench labels.
- [x] Record user-supplied hardware models and define supervised integration gates against the existing protocol in [firmware-integration.md](firmware-integration.md).
- [ ] Complete exact board/motor/encoder specifications, power supply, pinout and independent stop/watchdog review before firmware implementation.
- [x] Bring in the ESP32-S3 system bench for read-only Wi-Fi telemetry and physical BOOT-button tests.
- [x] Milestone 2. Add Live bench observations with unknown controller configuration, source metadata and export. Validate stale and reconnect behavior with mocked transport. See [Milestone 2](frontend-milestone-2.md).
- [ ] Verify the observation workflow on the physical ESP32 bench when it is available.

## Future features and current placeholders

- [x] **Advanced Control** supports repeatable simulation trials, custom arithmetic expressions, baseline overlays and JSON export.

- [ ] **Reach the Finish Line:** explanatory future-feature UI only. Requires real wheel encoder/position measurements and a cascaded position/balance controller. No current position tracking or autonomous travel.
- [ ] **General settling time and overshoot:** Engineer fields deliberately display N/A. Requires an agreed reference-step protocol and valid measurements; the existing challenge-specific sustained return-near-target measure is separate.
- [ ] **Calibrated robot model:** current simulator is educational, not a mechanically validated digital twin. Validate against measured hardware before claiming physical fidelity.
- [x] **Browser regression automation:** add development-only Playwright coverage with isolated production preview and mocked live transport. Hosted CI execution remains pending an authorized push.

Runtime gains and settings reset on reload. Recordings and saved Studio experiments persist per browser origin. The classroom relay shares device telemetry locally. Extend scope only when requested.

Architecture improvements also extract recording and command hooks, protect unreadable stored recordings from overwrite, retain exportable pending data after save failures, and keep emergency stop visible while scrolling at every viewport size. See [architecture.md](architecture.md).
