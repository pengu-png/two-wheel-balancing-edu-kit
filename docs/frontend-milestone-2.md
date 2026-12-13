# Frontend Milestone 2

Milestone 2 adds live observation recording to the existing read-only bench dashboard. The implementation continues the local Milestone 1 work in `.worktrees/frontend-foundation` on `codex/frontend-foundation`.

## Capture and review

Choose **Settings → Live bench** and wait for fresh telemetry. Use **Record** in the top bar to capture incoming dashboard frames. Navigation keeps the same connection and recording. Stop to save the observation or export the raw CSV. Saved observations and text summaries are in **Real-time Telemetry → Recordings**.

Each observation stores device timestamps, the available telemetry fields, the WebSocket origin, the stop reason, and an unknown PID configuration. CSV export keeps its existing columns and leaves missing values blank. The text summary reports the source and observation metadata. Observation rows omit PID comparison and experiment performance scores.

The recorder ends an observation when telemetry goes stale, the connection drops, device time runs backwards, or the 12,000-sample limit is reached. It preserves any samples captured before the interruption. A reconnect waits for fresh data and a new recording starts only on request.

## Storage compatibility

The existing browser-origin storage key still holds legacy PID sessions with their original fields. Observation records use a distinct type with `pid: null`. This version reads both types, with the same unreadable-storage backup and quota recovery behavior. An older dashboard cannot read the new observation type. The saved endpoint contains only the scheme, host and port.

## Verification

With Node.js 24.22.3, 28 frontend tests, lint, the production build and 24 Chromium checks across desktop, tablet and mobile passed. Verified capture across navigation, signed PWM and blank CSV fields, text metadata export, browser reload, stale and disconnected capture boundaries, timestamp reset, and separate observations after reconnect. The browser tests intercepted the WebSocket and confirmed zero outgoing bench commands. The review dialog was inspected at all three viewport sizes.

Physical ESP32 verification was deferred. The scope of these results is the frontend and mocked transport.
