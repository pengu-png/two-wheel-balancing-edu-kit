# BalanceLab roadmap

Status reviewed on 2026-11-17. This tracks observed implementation rather than promising delivery dates. See [development.md](development.md) for verification evidence and workflow.

## Completed in the frontend

- [x] Local static React/TypeScript application with Vite, locked npm dependencies and loopback development/preview scripts.
- [x] Play default experience, Learn concepts/guidance, and dark Engineer dashboard sharing one robot provider and PID/recording state.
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
- [ ] Review tablet usability: PID/safety controls below the twin/chart; narrow Learn cards. Preserve the current design until changes are requested.
- [x] Record user-supplied hardware models and define supervised integration gates against the existing protocol in [firmware-integration.md](firmware-integration.md).
- [ ] Complete exact board/motor/encoder specifications, power supply, pinout and independent stop/watchdog review before powered testing.
- [x] Add the experimental ESP32-S3 motor controller and dashboard integration. See the [commissioning guide](../firmware/BalanceLabDemo/README.md).

- [ ] Inventory actual hardware and define supervised firmware integration tests against the existing protocol, including stale/disconnected data, rejected/late acknowledgements, reset and independent emergency-stop/watchdog behavior.
- [x] Prepare an [ESP32-S3 MPU6050 USB sketch and PC WebSocket bridge](../firmware/imu_websocket_bench/README.md).
- [x] Verify the physical ESP32-S3 and MPU6050 over USB and stream readings to BalanceLab through the PC bridge. [Bench result](../firmware/imu_websocket_bench/README.md#bench-result-for-december-2-2026)
- [ ] Check pitch against known tilt angles and measure the stationary gyro offset.
- [ ] Resolve the Wi-Fi firmware build and verify the ESP32's own WebSocket server on the bench.
- [ ] Implement ESP32 robot control firmware after hardware requirements and safety behavior are agreed.

## Future features and current placeholders

- [ ] **Reach the Finish Line:** explanatory future-feature UI only. Requires real wheel encoder/position measurements and a cascaded position/balance controller. No current position tracking or autonomous travel.
- [ ] **General settling time and overshoot:** Engineer fields deliberately display N/A. Requires an agreed reference-step protocol and valid measurements; the existing challenge-specific sustained return-near-target measure is separate.
- [ ] **Calibrated robot model:** current simulator is educational, not a mechanically validated digital twin. Validate against measured hardware before claiming physical fidelity.
- [x] **Browser regression automation:** add development-only Playwright coverage with isolated production preview and mocked live transport. Hosted CI execution remains pending an authorized push.

Runtime gains/settings currently reset on reload; experiment recordings persist only per browser origin. Cross-device sync, hosted services and automatic deployment are not implemented or committed roadmap requirements. Extend scope only when requested.

Architecture improvements also extract recording and command hooks, protect unreadable stored recordings from overwrite, retain exportable pending data after save failures, and keep emergency stop visible while scrolling at every viewport size. See [architecture.md](architecture.md).

The local dashboard now has a read-only ESP32 access-point bench preset for the demo. It opens Engineer Overview with the bench firmware’s `/ws` stream, shows telemetry freshness, and provides reconnect and return-to-simulation actions. Physical rehearsal remains a separate check.

The BalanceLabDemo sketch includes gated MDD3A motor output, onboard pitch PID, acknowledged disarmed tuning and separate arm/start controls. The Tune ESP32 PID preset uses the existing /ws protocol. Physical end-to-end rehearsal and powered balancing remain pending.

GPIO4 switched-VIN estimates now use the PCB divider and flow through live telemetry and CSV. Serial SAVE retains reviewed wheel signs and drive limits for battery operation. Validate the VIN estimate, persisted setup and shutdown behavior on the physical assembly.
