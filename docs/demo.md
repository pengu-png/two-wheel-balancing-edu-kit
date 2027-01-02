# BalanceLab demo walkthrough

## Start the dashboard

Use Node 24 LTS (24.15 or newer) and npm. From the repository root:

```sh
cd balancedlab/BalanceLab-local-codex/balancelab
npm ci
npm run dev -- --strictPort
```

Open http://127.0.0.1:5173. On Windows, [Start-Dashboard.cmd](../firmware/SupportedBalance/Start-Dashboard.cmd)
can start the same dashboard on port 5173 or 4173 after dependencies are installed.
Use the address it prints. Recordings are saved by browser origin.

## Demonstrate in Simulation

1. Open **Play**. Start the simulated controller from the robot controls and use a simulation push.
2. Open **Learn**. Choose a guided question, make a prediction, change one gain, and watch the response graph.
3. Open **Engineer → PID Studio**. Show the draft and applied gains, live pitch, phase, and stop control.
4. Record a manual run. Use **Mark release** for a manual timeline marker and **Stop & review** to save it.
   Show the saved run under **Results**, then export its CSV. The release sample is labeled in the event column.

Run `npm test` and `npm run build` from the application directory to verify the local build.
The mocked live controls and simulation can be rehearsed without the ESP32.

## Optional live telemetry

The [SupportedBalance setup](../firmware/SupportedBalance/HOTSPOT.md) is for the
classic **ESP32 Dev Module** fixture. Its current station configuration expects
a 2.4 GHz hotspot named `HONOR X9d1`. The USB setup helper enters the password
locally. Keep the private WebSocket URL and credentials off the presentation
screen and out of Git.

For a telemetry-only demo, leave motor power disconnected and show the angle
and phase from the dashboard. Use Simulation if the connection cannot be
reproduced at rehearsal. The experimental drive firmware has no demonstrated
free-running reliability. Use the mechanically secured fixture and independent
power cutoff described in the setup guide for any separately rehearsed powered trial.
