# SupportedBalance — serial-armed PID diagnostics

The sketch defaults to DRIVE (motor outputs enabled, initially disarmed).
For DRY, comment out #define SUPPORTED_FIXTURE_TRIAL at the top of the sketch
and compile without extra flags. Only DRY leaves motor peripherals unattached.
Keep motor power disconnected for upload, reset and testing.
The drive path is experimental. Ground recovery is unverified.
Hand support or loose tethers cannot enforce travel or tip limits. Before
powered trials use a mechanically bounded support, wheel clearance from
hands and cables, and an independent motor power disconnect.

Classic ESP32 Dev Module, Arduino ESP32 3.3.12, same wiring and IMU calibration
as SerialReaction. Windows pyserial: python verify.py --test baseline
Other dry modes are tilt (beep on ACTIVE), loss and stop. Each opens COM10
115200, requires the DRY boot banner, then sends HB and one ARM. STOP,
BOOT and heartbeat expiry latch STOPPED. Reset with motor power off.
Telemetry adds corrected Y rate, PID percent request and applied packet width
to the SerialReaction fields. high_us is the signed proposed pulse width.
The dry monitor rejects any nonzero applied width.

## Changes from the lifted-wheel test

Use signed PID request for direction so rate feedback can oppose motion.
Gains in percent per degree, degree-second and degree/s are 1.5, 0, 0.08.
Integral contribution is disabled initially. When enabled, integration only
runs in ACTIVE, with a 2 degree-second bound and saturation protection.
Request threshold 0.8%, limit 15%, reversal pause 15 ms. These are provisional.
Arming requires less than 1 degree and 5 deg/s at verification. Retain 2 s
settling, 1 s quiet verification, 400 ms heartbeat deadline and finite packets.
Fixture/serial limits remain 8 degrees filtered tilt, 70 deg/s, encoder errors or
150 ticks net displacement on either side from activation. Continuous wireless DRIVE
widens these to 20 degrees, 180 deg/s and 10,000 ticks. Tick displacement is not a
physical travel guarantee. Dry window 6 seconds, serial drive window 1.2 seconds.
Wireless DRIVE has no automatic time limit: it runs until Stop, E-stop or a safety
trip. Its pose envelope also widens to norm 0.72-1.50 g, acceleration pitch 30 degrees
and lateral 0.90 g. Continuous motion-limit and widened-pose stops and unstable
verification can be reset from the dashboard once upright and still; emergency,
connection, encoder and hard sample/timing faults remain physically latched. While
stopped, telemetry uses the raw accelerometer pitch and gyro rate; Reset restarts the
controller filter from a fresh valid sample. The supported drive path has not yet
produced a measured corrective response.

## COM10 measurements, motor power disconnected

299 upright samples: pitch mean +0.242 deg, SD 0.011 deg, peak request
0.399%, no proposed packets. STOP and heartbeat-loss runs latched the
expected reasons. First tilt stopped at 8.017 deg. Second run timed out
after 6.004 s, 299 samples from -3.14 to +4.33 deg, requests -4.781 to
+6.959%. Applied width stayed zero.

Replay on rounded tilt samples (Ki zero), peak absolute request percent:
Kp 1.50 Kd .08 = 6.961, Kp 1.50 Kd .05 = 6.632,
Kp 1.25 Kd .08 = 6.026, Kp 1.25 Kd .05 = 5.599.
Keep baseline for comparison. This is input replay only. It cannot measure
motor breakaway, damping, actual balance point, stability or recovery.

## First supported ground trial, classic ESP32 on COM10

The latest flashed build used SUPPORTED_FIXTURE_TRIAL, enabling motor
outputs after serial arming. Ordinary builds remain dry. Keep motor power
disconnected for reset and upload. The dry verifier rejects this drive build.

The operator reported travel and tip stops, lateral containment, wheels on
the floor, and free pitch on release. ARM began near -0.06 degrees. After
settling and verification, ACTIVE ran from 64369 to 65569 ms. Sampled pitch
was -0.14 to -0.04 degrees. All observed pulse widths, both encoder changes
and invalid transition counts were zero. STOPPED by timeout. Operator confirmed
power off. This establishes neutral behavior only. Retain the baseline gains
until a measurable correction and recovery can be evaluated.

## BalanceLab USB tuning on Windows

Use this worktree, not the older ZIP. Requires the DRIVE sketch with PID
support and 14-column telemetry, Python with pyserial and wsproto 1.3.2
(installed in the local PlatformIO environment), and the local dashboard.
No Wi-Fi firmware is needed. From the worktree root in PowerShell:

    Set-Location balancedlab/BalanceLab-local-codex/balancelab
    npm.cmd run dev -- --strictPort

Open http://127.0.0.1:5173 in one tab. In Engineer > Settings save
ws://127.0.0.1:8788/ before selecting Live robot. First read START-HERE.md.
Secure the fixture, disconnect motor power, close serial monitors and
start this in a second PowerShell window from the worktree root:

    & "$HOME/.platformio/penv/Scripts/python.exe" -B .\firmware\SupportedBalance\fixture_trial.py --dashboard

Opening COM10 may reset the board. Check the DRIVE banner, then select
Live robot. In PID Studio type all three values manually. Dashboard defaults
and previous applied values are not board readback. Firmware source defaults
are 1.5, 0, 0.08. Limits are Kp 0-80, Ki 0-10, Kd 0-15 with up to three
decimal places. Apply and confirm only in WAIT or READY with motor power off.
Verify the exact Firmware confirmed line in the terminal. If missing, stop.
For a connection-only check exit with Ctrl+C without arming.

Keep the monitor open. Follow START-HERE.md for supervised fixture trials.
Only the terminal can arm. Dashboard stop requests latch STOPPED. A closed
dashboard ends the monitor and requests stop. Use the independent cutoff.
After each trial disconnect motor power, return to Simulation, restart the
monitor and repeat Live selection and Apply. Reset loses gains. Never tune
during motion. No physical validation of this bridge has been performed.

## ESP32 hotspot

See [wireless setup](HOTSPOT.md) for direct dashboard tuning. The ESP32 joins HONOR X9d1 on 2.4 GHz. Run Setup-HONOR.cmd after the first upload with motor power off. The USB monitor remains separate.
