# Repeat the supported trial on Windows

The board last ran the DRIVE build. If unchanged, skip compilation and upload.
The controller is experimental. It has not demonstrated balance recovery.
Use a secure fixture limiting travel, sideways escape and tipping in both
directions. Keep hands, cables and clothing clear of wheels and pinch points.
Use an independent physical cutoff within reach. Have a helper operate the
keyboard if necessary. Never rely on the software stop alone.

1. Disconnect motor power. Leave USB connected. Close other serial monitors.
   Extract the ZIP. Open PowerShell in the SupportedBalance folder and run

       & "$HOME/.platformio/penv/Scripts/python.exe" .\fixture_trial.py

   Alternatively use Python 3 with pyserial installed. COM10, 115200 baud.
   Opening serial resets the controller. No automatic ARM.
2. Check Supported DRIVE self-tests PASS. One short tone means move the top
   forward, two mean backward. Hold upright at the longer tone. Check READY
   and zero encoder errors. Use a support releasable outside the wheel area.
3. Only with fixture secured and cutoff accessible, enable motor power.
   Cut power immediately for idle motion. With READY showing and the terminal
   focused, press lowercase a ONCE without Enter. Any other key cancels.
   Stay upright through 2 s settling and 1 s continuous verification.
4. At the distinct high beep release the support without pushing. Cut power
   after 1 second or immediately for stop contact, unexpected movement, stall,
   lost telemetry or missing cue. The drive window expires after 1.2 s.
   If no high beep within 10 seconds of the keypress, cut power and cancel.
   Keep power disconnected before reset, reconnect or another attempt.

The controller latches STOPPED on BOOT, serial STOP or !, heartbeat loss
(400 ms), timeout or fault. The host also sends ! above 6 degrees, at
100 ticks net displacement or on encoder errors. Heartbeats need fresh data.
The monitor requires a fresh DRIVE banner. Compared with the inline trial
command, this copy also refuses an arm key pressed outside READY.
Console telemetry uses ms,state,reason,pitch,high_us,left,right,errL,errR,
phase_ms,hb_age_ms,rate,request,applied_us. Pulse widths are signed commands,
not electrical measurements. Save the terminal output for comparison.

## Rebuilding only if needed

ESP32 Dev Module, Arduino ESP32 core 3.3.12. Keep all sketch files together.
Arduino IDE uploads DRIVE by default. For DRY, comment out the
#define SUPPORTED_FIXTURE_TRIAL line and compile without additional flags.
Use verify.py only with DRY. To build DRIVE with Arduino CLI, restore the define,
disconnect motor power and run from inside this folder with arduino-cli on PATH:

    arduino-cli compile --fqbn esp32:esp32:esp32 --upload -p COM10 .

Do not change gains or limits to reproduce the previous trial.
MPU6050 SDA/SCL 21/22, AD0 grounded. MDD3A M1A/B 14/27 right, M2A/B 26/25
left. Left encoder 32/33, right 19/18. Calibration assumes the same mounting.
