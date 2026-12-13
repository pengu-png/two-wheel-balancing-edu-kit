# Frontend Milestone 1

## Baseline and reconciliation

The local implementation is on `codex/frontend-foundation` in `.worktrees/frontend-foundation`. It starts at `939856f`, the checkpoint for the verified Wi-Fi system bench. The original reliability and Play redesign drafts remain available in their original checkouts.

The milestone incorporates the reliability draft's recording and command hooks, storage recovery, test suite, lint and CI changes. It adapts the Play redesign's robot-first hierarchy, separate workbench and tuning columns, and stacked tablet layout to the shared light theme.

## Architecture decisions

- Keep React, TypeScript and Vite with the locked dependency set. The light theme uses shared CSS tokens, local font fallbacks and the existing SVG robot.
- Mount a single robot lifecycle, PID draft and recorder above all four sections. Navigation changes the displayed tools. Settings controls source selection and reconnection separately.
- Move the existing tuning, experiment guides and saved results into Telemetry. Guided Learning reuses the existing PID material and push challenges. Advanced Control has a clearly labeled Control Studio preview.
- Make the Live bench read-only at the UI and robot-hook boundaries. Use the existing WebSocket telemetry schema, including the bench AP endpoint or a user-supplied endpoint for the USB bridge. Retain the transport's command acknowledgement code and isolated tests for future command-capable firmware.
- Run the illustrative PID model in Simulation. Mock bench uses a local scripted stream that demonstrates PWM with a disarmed controller without opening a socket. The global header names the active source on every page.
- Treat controller state, left and right commanded PWM, and physical motor supply as separate BalanceGuard readings. A fresh bench pulse can display PWM alongside `DISARMED`. Missing or stale state and PWM display **Unknown**. Physical motor supply displays **Unknown**. The emergency action is available in Simulation. Bench software stop displays **Unavailable**.
- Preserve the v1 browser recording schema. Legacy sessions stay readable and exportable. New experiment recordings use Simulation and require an applied PID configuration.

## Local verification

The application checks use Node.js 24.22.3 and the existing lockfile. Chromium loads the production bundle from loopback with isolated storage. Its ESP32 stream is intercepted in the browser. The serial bridge suite uses a mock serial port and loopback socket.

| Check | Result |
| --- | --- |
| Locked installation | Passed with Node.js 24.22.3 |
| `npm test` | 26 passed, including 17 core and 9 DOM/hook checks |
| `npm run lint` | Passed |
| `npm run build` | Passed, including TypeScript checks |
| `npm run test:browser` | 21 passed across desktop, tablet and mobile |
| Serial bridge `npm test` | 2 passed against the same bridge sources in the bench worktree |

Overview screenshots were inspected at 1440 × 900, 768 × 1024 and 390 × 844. The browser suite checks a single socket across all four sections, retained telemetry, contiguous recorded samples, independent draft/applied gains, signed PWM with `DISARMED`, unavailable fields, stale/disconnected status, and absence of outgoing bench commands. It also exercises challenges, downloads, malformed and quota-limited storage, keyboard focus, reduced motion and persistent access to the simulated emergency stop.

The original bench firmware and serial bridge are included at the checkpoint. The December 6 handoff records the operator's earlier direct Wi-Fi dashboard check. This milestone's checks use simulated and mocked sources. Physical ESP32 and BOOT-button behavior with the new UI remain to be verified.

## Next milestone

Add **Live bench observation recordings** with an explicit unknown controller configuration and source metadata. Keep the stored PID session schema compatible, then check the capture, stale indication and reconnect workflow on the physical bench. Motor-supply sensing and firmware-confirmed safety states remain hardware dependencies. The full curriculum and controller editor are later milestones.
