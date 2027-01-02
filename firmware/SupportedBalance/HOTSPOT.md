# Wireless PID setup

Use the SupportedBalance folder here, not the old ZIP. No Python bridge or
internet is needed for wireless adjustments. The phone hosts the wireless
network. Set HONOR X9d1 to 2.4 GHz with WPA2-Personal and allow devices
to communicate with one another. Keep the laptop and ESP32 on that same
private network. The ESP32 no longer advertises its own access point.

1. Keep motor power disconnected. Secure the robot upright before boot.
   For a classic ESP32 Dev Module use Arduino ESP32 3.3.12, WebSockets
   by Markus Sattler 2.7.2 and ArduinoJson 7.4.3. Open SupportedBalance.ino
   alongside all five headers. The default upload is DRIVE, with motor outputs enabled.
   For DRY diagnostics comment out #define SUPPORTED_FIXTURE_TRIAL at the
   top of the sketch and compile without additional flags.
   The existing calibration and pin assignments are specific to this rig.
2. Keep motor power off and USB connected. Close Arduino Serial Monitor.
   Double-click Setup-HONOR.cmd, confirm the board port (default COM10),
   and enter the phone hotspot password at the hidden prompt. This Windows
   helper uses the local PlatformIO Python environment. It only sends the
   password after the new firmware requests setup. The board saves it in
   ESP32 preferences after joining. Later boots join automatically.
   For manual setup instead use Serial Monitor at 115200 with Newline,
   press EN and wait for USB setup. Send WIFI followed by one space and
   the hotspot password (8-63 printable ASCII characters). The serial
   input can be visible. Do not share the password, URLs or logs.
   After a failed join, check the band and password, then retry. The USB
   setup prompt also accepts USB for a serial-only boot. A failed initial
   join waits for setup, so turn the phone hotspot on before booting.
3. Save the full Dashboard URL privately. It includes a device-specific
   access key after ws://balancelab.local:81/ and survives power cycles.
   Re-entering credentials after a failed join generates a new key. If
   .local fails, use the full IP fallback printed at boot. The phone may
   change the IP. Run setup again with motor power off to see current URLs.
   Use a trusted hotspot only. WebSocket traffic is unencrypted and other
   hotspot users must not have access to your URL. If the phone isolates
   clients, neither URL will work until peer traffic is allowed.
4. Double-click Start-Dashboard.cmd and open the printed loopback address
   (http://127.0.0.1:5173 or http://127.0.0.1:4173) in one tab. Under
   Engineer > Settings paste the entire private URL, Save & reconnect,
   then select Live robot. No serial helper needs to remain running.
   Allow local network access if prompted. Check for fresh pitch and rate.
   In PID Studio enter all three numbers. The dashboard does not read back
   gains on connection. Ignore simulation defaults and presets. Firmware
   defaults are Kp 1.5, Ki 0 and Kd 0.08. Type fine values in the numeric
   boxes; they accept up to three decimals. Live limits are 0–80, 0–10 and
   0–15 respectively.
   Apply and confirm. Only an acknowledged Apply indicates success.
   Applying gains while disarmed does not require the visible-tab heartbeat.
5. Repeat Apply in WAIT or READY without uploading. If Apply times out,
   treat the gains as unknown. Cut motor power and check the connection.
   Ordinary trial completion keeps the IMU and dashboard connected.
   If a fault stops telemetry, do not rely on the last displayed reading.
## Temporary IMU-only DRIVE

The sketch currently defines SUPPORTED_IMU_ONLY_TRIAL. The dashboard shows
DRIVE · IMU only · continuous. Use a mechanically secured fixture that limits travel
and tipping. Arm & Start still runs the same preparation checks. Wireless motor output continues until Stop, E-stop or a firmware trip.
Wireless IMU-only drive cuts output at 22° relative to either angle reference or at 70°/s. Encoder counters are recorded for
diagnosis and do not trigger fault or travel stops in this build. The motor command cap for this mode is 300 µs per 1,000 µs cycle (30% duty). Recompile with SUPPORTED_IMU_ONLY_TRIAL commented
out to restore the encoder checks and continuous wireless DRIVE below.

## Wireless fixture trials

Use the updated local dashboard. Do not run fixture_trial.py or any other
serial controller at the same time. No USB connection is required during
wireless operation. Opening a serial monitor can reset the ESP32.

First exercise the complete sequence with DRY and motor power disconnected.
Check that hiding the tab while armed stops the trial and that BOOT and the
dashboard emergency stop latch STOPPED. Reset physically between tests.
The DRY build never attaches the motors and its diagnostic window is 6 s.

For DRIVE, upload the sketch as supplied in Arduino IDE with motor power
disconnected. If you selected DRY earlier, restore the define first.
Check that the dashboard shows DRIVE · continuous. This build is experimental
and permits continuous drive. Use supervision in a controlled area, keep hands,
cables and clothing clear of the wheels, and keep an independent motor cutoff
within reach. Start in a travel-limiting fixture, then release it when ACTIVE
appears. Do not leave the robot unattended. No physical trial or wireless
latency check has been performed on this hardware.

1. With motor power off, hold the true upright position in the fixture.
   In Engineer > Overview choose Set current angle to 0° and confirm.
   This optional calibration needs one continuous second of stillness.
   Confirm the offset and near-zero
   displayed angle. The existing absolute tilt limit remains in force.
2. Apply PID in PID Studio for this connection. Return to Overview and
   wait for READY. Keep the tab visible. For a supervised DRIVE trial only,
   enable motor power with the cutoff ready. Cut power for any idle motion.
3. Choose Arm & Start and confirm once with the fixture secured and hands clear.
   The dashboard waits for the Arm acknowledgement before sending Start.
   Starting enters SETTLING for two seconds then VERIFY for
   one continuous steady second, with a five-second preparation deadline.
   Keep the fixture in place through SETTLING and VERIFY; release it when
   ACTIVE appears. Removing the fixture during verification cancels the quiet
   window. Motion begins automatically when verification succeeds. In wireless
   DRIVE it then stays active until Stop trial, Emergency stop or a firmware
   safety trip. DRIVE has no automatic time limit; DRY still ends after 6 seconds.
   Watch the phase display.
4. Cut power immediately for unexpected motion, missing updates, fixture
   contact or before touching the robot. Stop trial and Emergency stop end
   drive. Stop, Disarm, E-stop, BOOT and faults latch STOPPED. Continuous
   DRIVE still stops on 22° tilt relative to either reference, 180°/s, 10,000
   ticks net displacement of either wheel, encoder errors, hard controller or
   sensor faults, BOOT, or dashboard/connection loss. Continuous mode widens
   the transient pose envelope to 0.72–1.50 g, 30° acceleration pitch and
   0.90 g lateral; these stops are recoverable from the dashboard. The
   firmware also checks the dashboard telemetry echo (1 s while armed or
   running) and WebSocket pong (400 ms after wireless control). These are
   software timeouts, not guaranteed physical stopping times. Do not leave
   the robot unattended.
5. When finished, press Stop trial with PID applied, leave the dashboard
   connected and visible. Cut motor power while keeping ESP32
   logic power on. End any recording. Hold the secured robot still within
   1° of calibrated upright for one second with the wheels stationary.
   In Engineer > Overview choose Reset trial and confirm. This returns to
   WAIT with motor commands off, clears accumulated PID error and keeps the
   existing angle zero and gains. A normal DRY timeout also allows Reset trial
   once upright and still. Apply new gains as desired. Wait for READY, then
   confirm Arm & Start again. No USB or reboot needed.
6. In continuous DRIVE, a tilt, rate or travel limit stop, or an unstable
   start/verification stop, or a widened pose stop, can be cleared with Reset trial
   once the robot is upright and still. No reboot is needed. E-stop, BOOT, connection loss,
   encoder or hard controller/sensor faults and other abnormal stops still require
   physical reset with motor power off. A physical reset or power cycle clears
   zero and gains. Reconnect, calibrate and apply again. Serial trials still
   require physical reset. Reset trial is available only with the matching
   updated dashboard and firmware on the original session.

After any stop, fresh IMU samples continue with accelerometer pitch and gyro rate while
they are valid. Recoverable motion-limit stops can be cleared from the dashboard once
upright and still; Reset restarts the controller filter from a fresh valid sample.
Hard controller/sensor, encoder and connection stops require physical reset with motor
power off.

## Record an encoder stop

In the dashboard, choose Record experiment before Arm & Start. Leave it
recording until STOPPED appears, then choose Stop & review and save the
session. Under Results & Comparison, choose CSV for that session. The
export includes pitch, gyro rate, trial phase, stop reason, PID request,
applied_us, both encoder tick counts and both encoder error counters.
applied_us is the signed pulse width commanded by the firmware in
microseconds. The CSV contains the samples received by the dashboard.
Older firmware leaves the added diagnostic columns blank.
