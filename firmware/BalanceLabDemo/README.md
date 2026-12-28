# BalanceLab ESP32-S3 balance controller

This experimental sketch can energize both wheels. It boots disarmed and forgets the drive configuration on reset. There is no automatic restart. Keep an independent motor-power cutoff accessible. The browser, Wi-Fi heartbeat and timer callback all depend on functioning electronics. None provides independent isolation.

## One upload

Open BalanceLabDemo.ino with all sibling headers and bench_wifi.cpp present. Target ESP32S3 Dev Module, Arduino-ESP32 3.3.12, WebSockets 2.7.2 and ArduinoJson 7.4.3. Verify the exact board, USB port, wiring, driver ratings, power protection and independent cutoff with the lab supervisor. The pin map follows the direct-wired system bench. This sketch has no carrier relay control.

| Function | GPIO |
| --- | --- |
| MPU6050 SDA, SCL | 8, 9 |
| MDD3A left A/B, right A/B | 11/12, 13/14 |
| Left encoder A/B, right A/B | 15/16, 17/18 |

Keep motor power disconnected for upload, reset and the first checks. Open Serial Monitor at 115200 with newline. Hold the IMU still, +Z up, during calibration. Pitch is rotation about sensor Y. Verify that tipping the assembled chassis forward and back changes pitch with the expected gyro sign. Check the actual balance point against the fixed zero-degree reference. Correct mounting before testing if the axes or zero are wrong.

Run npm.cmd run preview -- --strictPort from the built application directory. Open the printed local HTTP URL and join the BalanceLab access point with the password printed at boot. Select Settings → Tune ESP32 PID. One dashboard connects to ws://192.168.4.1:81/ws. Use Reconnect PID after a dropped connection. Connect ESP32 bench is observation only.

## Commission once per boot

With motor power disconnected, use the reviewed pin map and bench evidence to determine both wheel signs. A sign of 1 selects PWM on A with B low for a positive pitch correction. A sign of -1 selects PWM on B with A low. Each wheel must move the axle toward the direction of positive lean. Mirrored mounting and reversed wiring can change either sign. Do not infer these values from encoder counts alone.

Enter this USB Serial line with measured signs and supervisor-reviewed limits substituted for the placeholders.

    DRIVE <leftSign> <rightSign> <maxDutyPercent> <maxKp> <maxKi> <maxKd>

The duty cap is an integer from 1 through 25. Firmware rejects limits above 80, 10 and 15 respectively. These are software ceilings. The displayed starting gains are diagnostic examples. Determine operating limits and gains independently for your assembly. Wait for the drive configuration confirmation. Reapply gains after configuration or reconnect. If a prior diagnostic setting prevents Apply, use Reconnect PID first.

## Supervised checkout

1. With motor supply isolated, verify zero outputs at boot and after reset. Apply reviewed gains in BalanceLab and confirm Synced. The firmware accepts changes only when disarmed. Verify the acknowledgement, then Arm motors and Start balancing separately while holding the chassis upright. Arm expires after 10 seconds. Both commands require pitch within 4 degrees and rate within 12 degrees/s.
2. With motor power still disconnected, instrument both driver inputs. Verify signed corrective PWM for small tilts in both directions, Stop and disarm, emergency stop, fall handling, Wi-Fi loss, and output timeout. Check the physical cutoff independently. A loss of dashboard pong for 600 ms trips active control. A separate software timer checks every 5 ms for nonzero PWM older than 20 ms. A scheduler failure can defeat that timer. The browser can continue answering pings when the page is unresponsive.
3. Only after the preceding checks, verify wheel direction under supervision on a restrained fixture with wheels clear. Cut motor power immediately for unexpected direction or movement. Do not attempt free balancing until both signs and every stop path are verified. Keep clear of wheels and use the independent cutoff if the browser or controller fails.
4. Stop and disarm before changing gains. Apply one change, confirm, arm and start again. Record actual trials with the applied gains. Reset controller clears a fall or emergency latch only while upright. Sensor, timing or PWM faults require investigation and a board reset with motor power isolated.

The 200 Hz target loop estimates pitch and applies a bounded PID request to both motors. A 20-degree lean or 300 ms of continuous saturation stops active drive. BALANCING indicates an active loop. It does not establish stability. Encoder counts are diagnostic only. There is no drift or position controller, battery protection or calibrated performance claim. Validate recovery, current, timing, gain limits and stability on the actual assembly.

[Cytron MDD3A datasheet](https://cdn.robotshop.com/media/c/cyt/rb-cyt-260/pdf/cytron-3a-4-16v-dual-channel-dc-motor-driver-datasheet.pdf)
