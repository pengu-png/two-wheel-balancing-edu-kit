# ESP32-S3 and MPU6050 bench test

The ESP32-S3 reads the MPU6050 and prints measurements over USB Serial. A small WebSocket bridge on the PC forwards the readings to BalanceLab. Keep the motor driver and motors disconnected for this bench test.

## Wire the sensor

With USB unplugged, connect a 3.3 V-compatible MPU6050 breakout as follows. GPIO8 and GPIO9 are exposed on the ESP32-S3-DevKitC-1. Confirm the labels and availability on your exact board before wiring. Use the GPIO labels, since they differ from the header position numbers. [Espressif DevKitC-1 pinout](https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.1.html)

| ESP32-S3 | MPU6050 breakout |
| --- | --- |
| `3V3` | `VCC` on a breakout rated for 3.3 V input |
| `GND` | `GND` |
| `GPIO8` | `SDA` |
| `GPIO9` | `SCL` |
| `GND` (optional) | `AD0` if exposed and using address `0x68` |

SDA and SCL need pull-ups to 3.3 V. Use the breakout's existing pull-ups if they're present and tied to the 3.3 V rail. Leave `INT`, `XDA`, and `XCL` disconnected. The sketch probes both `0x68` and `0x69` and expects `WHO_AM_I=0x68` at either address. [Espressif I²C guide](https://docs.espressif.com/projects/arduino-esp32/en/latest/api/i2c.html) · [MPU6050 register map](https://invensense.tdk.com/wp-content/uploads/2015/02/MPU-6000-Register-Map.pdf#page=45)

## Upload in Arduino IDE

1. Install **esp32 by Espressif Systems** in Boards Manager. If the package is missing, add `https://espressif.github.io/arduino-esp32/package_esp32_index.json` under **File → Preferences → Additional Boards Manager URLs**. Select your specific board and USB port. For a generic ESP32-S3 dev board, select **ESP32S3 Dev Module**. If using native USB for Serial on that board profile, enable **USB CDC On Boot**. [Arduino-ESP32 installation](https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html) · [Arduino-ESP32 board options](https://docs.espressif.com/projects/arduino-esp32/en/latest/guides/tools_menu.html)
2. Open [imu_websocket_bench.ino](imu_websocket_bench.ino) and click **Upload**. The sketch uses the Arduino ESP32 core's built-in `Wire` library.
3. Open **Serial Monitor** at **115200 baud**. Press the board's reset button if you missed the startup messages.

If Windows reports `cc1plus.exe: CreateProcess: No such file or directory`, try **Verify** from a short local path outside OneDrive. Keep the folder and `.ino` names identical. On Arduino IDE 2.3.11 with ESP32 core 3.3.12, the Serial-only sketch failed from the OneDrive worktree and compiled from a local temporary folder with the same ESP32-S3 settings. [Arduino guidance on cloud-synced sketch folders](https://support.arduino.cc/hc/en-us/articles/7213793867036-Improve-compilation-time-with-Arduino-IDE)

## Check the sensor

- Wait for `MPU6050 ready` with a valid address and `WHO_AM_I=0x68`. If it reports `MPU6050 unavailable`, unplug USB before checking the connections and the breakout's power and pull-ups.
- Hold the board still and level with its component side up. Pitch should be near 0° when the chip axes are level. Gyro Y should be near 0°/s at rest, with some uncalibrated offset possible.
- Tilt the board around the sensor's Y axis. Tipping the sensor's +X edge down gives positive pitch. Hold it at roughly +15°, then at −15°. The pitch should follow both angles, and gyro Y should return near its resting reading when held still. This sketch calculates pitch from gravity, so judge angle accuracy at rest.

## Connect BalanceLab over USB

Confirm readings in Arduino Serial Monitor, then close Serial Monitor to free the COM port.

Run these commands from `firmware/imu_websocket_bench/serial_bridge` with Node.js 24 and npm.

```powershell
npm.cmd ci
npm.cmd start -- COM8
```

Open BalanceLab from its local HTTP development address. Under **Settings → Live robot**, enter `ws://127.0.0.1:8787/` and select **Save & reconnect**. When the connection says **Connected**, tilt the sensor and watch the Overview angle chart.

The bridge forwards valid sensor lines about twice a second and timestamps them on arrival. It reports `DISARMED` and supplies a 0° reference. If readings stop, BalanceLab shows **Stale**. The bridge rejects each robot command locally with a matching `ok: false` acknowledgement. [BalanceLab WebSocket protocol](../../balancedlab/BalanceLab-local-codex/balancelab/README.md#esp32-websocket-integration)

The bridge prints the first pitch reading when sensor data arrives. If COM8 opens and stays silent for two seconds, the bridge pulses the adapter's RTS reset line once while leaving DTR released. This starts the ESP32 again without changing the firmware. On an ESP32-S3 development board, the USB adapter's RTS and DTR lines normally connect to the enable and boot pins through the automatic reset circuit. [Espressif reset and boot wiring](https://docs.espressif.com/projects/esptool/en/latest/esp32s3/advanced-topics/boot-mode-selection.html)

The bridge sends WebSocket keepalive pings so readings from the bench USB adapter arrive continuously. BalanceLab marks the connection fresh when it receives sensor telemetry.

Run `npm.cmd test` in the bridge directory to verify the WebSocket protocol with simulated serial input.

## Bench result for December 2, 2026

- The Serial-only firmware was uploaded to the physical ESP32-S3 on COM8 using the saved build artifacts. The upload verified the written data and reset the board. The board identified the MPU6050 at I²C address `0x68` and read `WHO_AM_I=0x68`.
- With the motor driver disconnected, BalanceLab's connection code received 14 real readings in seven seconds through the PC bridge. The largest observed gap was 762 ms. The user confirmed the dashboard connection worked. The bridge also returned a matching rejection acknowledgement for a test command.
- The recovered firmware image and upload helper are stored in the ignored `.tools/serial-prebuilt-esp32s3` directory in the local test worktree. A fresh Windows build of the cleaned sketch hit the `cc1plus.exe` process-launch error. Its Serial-only logic matches the uploaded firmware, with updated startup banner text. Checks against known tilt angles, the stationary gyro offset, and the ESP32's own Wi-Fi WebSocket server remain open.
