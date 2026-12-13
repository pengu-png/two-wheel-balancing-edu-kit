# BalanceLab serial system bench

This Arduino sketch tests the ESP32-S3, the MPU6050, both MDD3A driver channels, both quadrature encoders, and the pack voltage. USB Serial prints signed encoder ticks, gravity-based pitch, gyroscope X/Y/Z in degrees per second, and the filtered pack voltage in Monitor mode. The BOOT button triggers one short pulse at a time.

## Wiring

Use the GPIO labels on your board. Do the wiring with USB and motor power disconnected. [ESP32-S3-DevKitC-1 pinout](https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.1.html#header-block)

| ESP32-S3 | Connection |
| --- | --- |
| GPIO5 | Battery divider junction |
| GPIO8, GPIO9 | MPU6050 SDA, SCL |
| GPIO11, GPIO12 | MDD3A logic header M1A, M1B |
| GPIO13, GPIO14 | MDD3A logic header M2A, M2B |
| GPIO15, GPIO16 | Left encoder A, B |
| GPIO17, GPIO18 | Right encoder A, B |
| GND | MPU6050 GND, encoder grounds, MDD3A logic GND |

- Power the ESP32 via USB. Leave the MDD3A `5V0` output disconnected. Connect each motor's two power wires to its pair of MDD3A screw terminals. Connect the motor supply to `VB+` and `VB-` through the bench's independent motor-power cutoff. Keep the motor supply off for upload and the initial checks. [Cytron MDD3A wiring and PWM mode](https://my.cytron.io/tutorial/getting-started-mdd3a-makerdrive-motor-driver-using-arduino)
- Verify each encoder's connector pin order, supply rating, and A/B output levels. ESP32 inputs need 3.3 V-compatible signals. Use the board's `3V3` for encoders rated for 3.3 V operation. If an encoder requires a higher supply, verify its output type and level-shift as needed. Use a 3.3 V-compatible MPU6050 breakout with SDA/SCL pulled up to 3.3 V. [Espressif ESP32-S3 electrical specifications](https://www.espressif.com/sites/default/files/documentation/esp32-s3_datasheet_en.pdf)
- Leave GPIO4, GPIO6, GPIO7, and GPIO10 disconnected for this standalone test. The sketch works with a directly powered MDD3A and an independent cutoff. It does not control a carrier-board motor-power relay.
- Connect 100 kΩ from pack positive to the GPIO5 junction and 20 kΩ from the junction to pack negative. Place 100 nF between GPIO5 and ESP32 GND, close to the board. Connect divider ground to ESP32 GND and keep motor return current out of the sense-ground wire. With the pack disconnected from the divider, power or reset the ESP32. Reconnect the pack to the divider after the sketch starts, with motor power still off for the initial readings. [Espressif ADC startup and filter guidance](https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/schematic-checklist.html#adc)

## Run the checks

1. Open [serial_system_bench.ino](serial_system_bench.ino) in Arduino IDE with **esp32 by Espressif Systems** 3.x or 4.x. Install **WebSockets** 2.7.2 by Markus Sattler and **ArduinoJson** 7.x by Benoit Blanchon in Library Manager. Select the exact board or **ESP32S3 Dev Module** for a generic board, select the USB port, and upload. Use **USB CDC On Boot** if the board is connected via native USB. Open Serial Monitor at **115200 baud**. [Espressif Arduino board options](https://docs.espressif.com/projects/arduino-esp32/en/latest/guides/tools_menu.html)
2. With motor power off, turn each wheel slowly by hand. Its `L` or `R` count should increase in one direction, decrease in the other direction, and hold steady when the wheel is still. `AB` shows the current A/B levels. `skipped` counts observed two-bit state jumps. Tilt the MPU6050 and hold it still to check that pitch responds and the gyro rates return near their resting values. If you see `IMU unavailable`, check the sensor and wiring. The encoder check can continue independently.
3. For the powered check, secure the chassis with both wheels off the bench and keep the independent power cutoff within reach. Enable motor power under supervision. Once `Next L+` appears, hold **BOOT** for about two seconds, then release. The sketch accepts holds from 1.8 to 5 seconds. Each accepted release gives one 20% PWM pulse for two seconds, then returns both inputs low for braking. [Cytron MDD3A truth table](https://cdn.robotshop.com/media/c/cyt/rb-cyt-260/pdf/cytron-3a-4-16v-dual-channel-dc-motor-driver-datasheet.pdf#page=4)
4. Repeat the hold and release for each direction. The monitor shows the next test in order: `L+`, `L-`, `R+`, `R-`, then back to `L+`. A fresh BOOT press during a pulse cancels it without advancing the sequence. Leave BOOT released while the board powers up or resets because GPIO0 selects the download mode. [Espressif ESP32-S3 boot modes](https://docs.espressif.com/projects/esptool/en/latest/esp32s3/advanced-topics/boot-mode-selection.html)

The result line shows elapsed milliseconds and `dL`/`dR`, the change in ticks for both encoders during the pulse. Verify that only the commanded wheel moves and the same wheel's tick change reverses when you send the opposite command. The signs depend on motor and encoder wiring. The sketch counts all four quadrature edges and reports ticks without assuming the gearbox ratio or how the encoder's PPR is specified. Pitch is a gravity-based estimate for a stationary sensor. If a 20% pulse does not move the wheel, disconnect motor power and check wiring and mechanical binding before another test.

In Monitor mode, `Battery` is the average of the middle 12 of 16 calibrated GPIO5 samples, multiplied by six to estimate pack voltage. Compare against a multimeter across the pack terminals at rest and during a supervised motor test. A steady voltage drop visible on both instruments indicates pack sag. A reading near zero can mean the pack is disconnected.

For encoder wiring diagnosis, upload the [encoder pin check](../encoder_pin_check/encoder_pin_check.ino) with motor power off. Keep the encoders powered and turn one wheel at a time by hand. The sketch reports each pin's logic level and the edges detected since the last line at 20 Hz, with Serial Monitor at 115200 baud.

## Graph or export the readings

Change `kOutputMode` near the top of the sketch and upload again with motor power off. `OutputMode::Monitor` is the default and shows the next motor test, encoder diagnostics, and pulse summaries.

| Mode | Where to view it |
| --- | --- |
| `OutputMode::GyroPlot` | Close Serial Monitor and open **Tools → Serial Plotter** at **115200 baud**. Turn the chassis by hand with motor power off to see the three gyro traces in degrees per second. |
| `OutputMode::EncoderPlot` | Open Serial Plotter at **115200 baud** to compare left and right encoder ticks. Samples drawn from a motor pulse appear together just after it ends. |
| `OutputMode::EncoderSignalPlot` | Open Serial Plotter at **115200 baud** to compare the raw A/B logic levels. Each BOOT-triggered pulse uses 15% PWM for up to two seconds and publishes its trace after PWM stops. |
| `OutputMode::Csv` | Open Serial Monitor at **115200 baud**, copy the lines from your run to a `.csv` file, and open it in Excel or import it into Google Sheets. Use `time_ms` as the horizontal axis, with the gyro and encoder readings on separate charts. |

In **EncoderSignalPlot**, start with both wheels off the bench and the independent cutoff within reach. Hold BOOT for about two seconds and release as usual. The direction sequence starts at `L+` after reset. The plot stays still until the pulse ends, then shows up to 32 snapshots, starting with the initial pin levels and followed by levels read when either encoder interrupt fires. The horizontal axis is the order of observations. The `LA`, `LB`, `RA`, and `RB` traces use vertical offsets of 0, 2, 4, and 6. The two levels in each trace correspond to logic LOW and HIGH. For the moving wheel, look for alternating steps on A and B. The stationary wheel's two traces should stay flat. If the commanded wheel does not turn at 15%, cut power and inspect the setup before trying the regular 20% bench test.

GyroPlot, EncoderPlot, and CSV use the 100 ms reporting interval. During a motor pulse, EncoderPlot and CSV buffer encoder samples and send them after PWM stops. CSV includes the original sample timestamps and leaves gyro fields blank during the pulse. The `motor_test` column labels pulse samples with `L+`, `L-`, `R+`, or `R-`. Reset with motor power off and BOOT released if you missed the column header, or paste this as the first line yourself.

```csv
time_ms,left_ticks,right_ticks,pitch_deg,gyro_x_dps,gyro_y_dps,gyro_z_dps,motor_test
```

[Arduino Serial Plotter guide](https://docs.arduino.cc/software/ide-v2/tutorials/ide-v2-serial-plotter/)

## Connect over Wi-Fi

In `OutputMode::Monitor`, the ESP32 starts a password-protected 2.4 GHz access point. It generates a new password at startup and prints the SSID, password, and full WebSocket URL to Serial Monitor. The computer connects directly to the ESP32 for this test. [Espressif access point documentation](https://docs.espressif.com/projects/arduino-esp32/en/latest/api/wifi.html#softap)

1. Keep motor power off. Start local BalanceLab over HTTP before switching the computer's Wi-Fi. From the repository root, use the already installed application dependencies and run `npm.cmd --prefix balancedlab/BalanceLab-local-codex/balancelab run dev -- --strictPort`. Open the loopback URL it prints.
2. In Windows Wi-Fi settings, join the `BalanceLab-…` network using the password printed by the ESP32 at **115200 baud**. Windows may report that the network has no internet. The local BalanceLab tab still runs on the same computer. If you missed the startup lines, disconnect the battery from the divider and reset with motor power off.
3. In **Settings**, choose **Live bench**. The default endpoint is `ws://192.168.4.1:81/ws`. If the ESP32 prints a different address, enter it and select **Save & reconnect**. If the browser prompts for local network access, allow it for the local BalanceLab page. Tilt the MPU6050 by hand. With the pack connected to the divider after boot, compare **Real-time Telemetry → Monitor → Battery voltage** with the bench meter.
4. Disconnect the computer from the ESP32 network and check that fresh telemetry stops. Rejoin the network and select **Save & reconnect**. Capture the observed connection state and confirm the chart resumes with fresh readings. Check **Stale** separately if the socket remains open and telemetry pauses. A closed socket should show **Disconnected**.

The `/ws` endpoint (also available at `/`) sends pitch, Y-axis gyro, signed PWM, and filtered battery voltage using the existing BalanceLab format. It requires fresh IMU readings. The `/bench` endpoint also sends both encoder counts and A/B states, all three gyro axes, and driver pulse status. Point the Node WebSocket example below at the printed IP and port with the `/bench` path to view those fields. Robot commands receive rejection acknowledgements. Use the physical BOOT button and independent motor-power cutoff for the supervised motor check.

Set `kEnableWiFi` to `false` for a USB-only build. The Serial Monitor and USB bridge continue to use the same serial output.

The December 6 build compiled for **ESP32S3 Dev Module** with Arduino-ESP32 3.3.12, WebSockets 2.7.2, and ArduinoJson 7.4.3. Local binaries and flash offsets are in the worktree's ignored `.tools/combined-wifi-esp32s3` folder. The Windows build used a per-build compiler flag override to pass the long SDK include list directly to the preprocessor as a response file. Host checks covered both JSON streams, unavailable pitch, and command rejection. The corrected build was flashed and verified on COM8. On USB-only boot the ESP32 printed its SSID and WebSocket endpoint alongside live IMU readings without a BOOT press. The operator confirmed the direct Wi-Fi dashboard check after joining the ESP32 access point. Timed disconnect and reconnect behavior, raw `/bench` frames, and battery voltage accuracy under motor load over Wi-Fi were outside that reported check.

## Forward USB readings to WebSocket

Keep the motor supply off for the connection check. Keep the ESP32 and sensors powered by the appropriate logic supplies, and close both Arduino Serial Monitor and Serial Plotter to free the USB port. From the [bridge folder](serial_bridge), run the commands below. Replace `COM8` with the ESP32 port shown in Arduino IDE if needed.

```powershell
npm.cmd ci
npm.cmd start -- COM8
```

If the port opens but the ESP32 is silent, switch off motor power before trying `npm.cmd start -- COM8 --reset`. This uses the USB adapter's reset line once.

| Local endpoint | Stream |
| --- | --- |
| `ws://127.0.0.1:8787/` | BalanceLab telemetry. Use `OutputMode::Monitor` for MPU6050 pitch, Y-axis gyro readings, and signed PWM duty. Set this endpoint under **Settings → Live bench** in your local BalanceLab app. |
| `ws://127.0.0.1:8787/bench` | Raw bench JSON for the selected sketch output, including both encoder counts and all three gyro axes in `Monitor`, or raw A/B logic states in `EncoderSignalPlot`. The signal plot emits its observations after each pulse. |

To inspect the raw messages while the bridge is running, open a second terminal and run:

```powershell
node -e "const ws = new WebSocket('ws://127.0.0.1:8787/bench'); ws.onmessage = event => console.log(event.data)"
```

Both endpoints bind to this computer only. The bridge rejects balance and motor commands with the existing acknowledgement format. BalanceLab requires valid pitch samples to display a live connection. When the monitor reports zero on all three accelerometer axes, `/bench` preserves the raw values and reports `pitch_deg: null`, because pitch cannot be estimated from a zero vector. Raw encoder traces can still reach `/bench` while a plot-only sketch is running. Plotter mode traces retain sample order, and the bridge receipt times describe when it received the burst.

In **Real-time Telemetry → Monitor**, the left and right motor cards show the signed PWM duty the ESP32 set. With `OutputMode::Monitor`, both cards show `0%` between tests. A BOOT pulse shows `+20%` or `−20%` on the selected motor while it is active. These are driver command values. Encoder ticks and skipped transitions remain available on `/bench` for checking physical wheel motion.

The bridge sends the filtered reading as `battery_voltage` on both endpoints when present. BalanceLab shows it on **Real-time Telemetry → Monitor → Battery voltage**. The raw `/bench` stream can report battery voltage even when the IMU is unavailable.

## Shared-dashboard handoff

The starting point is the verified ESP32 access-point bench on COM8, with `ws://192.168.4.1:81/ws` for BalanceLab. The December 6 check confirms one PC could join the access point and use the dashboard. Keep the USB Serial path available for diagnosis. The generated firmware bundle is local under `.tools/combined-wifi-esp32s3`.

The proposed lab setup is to serve the built BalanceLab files from a PC on a trusted Wi-Fi network and have the ESP32 join that network in station mode. Students would open the PC's static dashboard URL and connect to the ESP32's telemetry address. This depends on the lab network allowing devices to reach each other. Keep development and preview loopback-only. Browser-local recordings remain with the browser that made them.

1. Confirm the target network and verify access from a second device.
2. Add station mode with local Wi-Fi configuration and preserve the existing access-point bench for offline use.
3. Serve a production build from the lab PC. Verify two devices can open the dashboard and receive live telemetry at the same time.
4. Record disconnect and reconnect behavior and compare battery telemetry against the meter in a supervised motor test. Keep the motor commands on the physical BOOT button and use the independent cutoff for the powered test.
