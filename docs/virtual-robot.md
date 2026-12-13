# Milestone 3 · Virtual Robot IoT lab

## Run a first experiment

Use Node 24.15+ on the 24.x line. From the frontend-foundation worktree open two terminals in `balancedlab/BalanceLab-local-codex/balancelab`. Run `npm ci` once for a fresh checkout.

1. Start `npm run virtual`. Keep this terminal open for fault injection.
2. Start `npm run dev` in the second terminal. Open its local HTTP URL and select **Settings → Virtual Robot**. Leave Live bench for physical telemetry.
3. Open another tab and select the same source. Check for two observers. Record in only one tab at a time since browser storage is shared.
4. Record a few seconds, then type `loss` and press Enter in the emulator terminal. Watch missing frames increase. Type `normal` to recover.
5. Type `disconnect`. Save the partial observation. Wait for fresh data, then start a separate recording. Review both under **Real-time Telemetry → Recordings**.

## Terminal scenarios

| Input | Effect for every observer |
| --- | --- |
| physics | Start the [pendulum model](physics.md) with estimated defaults and one push at 4 s |
| normal | Restore the synthetic waveform |
| delay | Queue samples for 500 ms with original timestamps |
| loss | Omit every third generated frame |
| pause | Keep sockets open without sending frames |
| imu / invalid | Send missing pitch or malformed JSON. Both lead to stale telemetry after two seconds |
| encoder | Show unavailable wheel ticks while pitch continues |
| battery | Send a synthetic 9.6 V reading |
| disconnect | Close all sockets once and resume normal output |
| restart | Reset device uptime and resume normal output |

## Design decisions

The emulator uses the development dependency `ws` to serve multiple real sockets on `ws://127.0.0.1:8787/ws`. It accepts local HTTP browser origins and non-browser clients without Origin. It shares a nominal 20 Hz clock, ignores malformed commands and rejects numbered commands. It has no serial access. Keep it local. There is no authentication or LAN deployment.

Each frame follows the dashboard telemetry schema with a virtual-only metadata object containing scenario, sequence, observers and synthetic left/right ticks. The physical adapter rejects marked frames. Virtual mode requires the marker. It identifies the source but provides no cryptographic verification. The physical firmware and its protocol are unchanged.

In normal mode pitch is a sine wave and angular velocity its derivative. Wheel ticks illustrate hand rotation with zero commanded PWM. Use physics for balancing dynamics. Entering or leaving physics resets the device clock. Finish any active observation before switching scenarios. The panel estimates sample rate from device timestamps and missing frames from sequence gaps across up to 41 accepted frames. These estimates do not measure network latency. When the stream becomes invalid, stale readings are hidden.

Only Virtual Robot retries closed sockets automatically, every two seconds. A reconnect clears the display buffer. Stale data, a backwards timestamp or disconnect ends the observation. A recovered link never resumes recording on its own. Saved observations retain the virtual label and null PID. Virtual CSV adds source, tick counts and sequence. Existing physical CSV columns are unchanged.

## Verification

Stop both the standalone emulator and the classroom relay before running `npm run test:browser` after a production build. One Playwright test starts its own server on port 8787, opens two observers and covers three viewport widths. Existing physical bench tests still use intercepted sockets. No hardware is required.
