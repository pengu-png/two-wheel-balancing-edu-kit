# ESP32-S3 motor encoder bench test

This standalone Arduino sketch runs both motors at a fixed 20% duty cycle and captures all four encoder inputs on rising and falling GPIO interrupts. Use it to check channel activity, A/B phase, and direction with the wheels off the bench.

## Wiring and voltage

The GPIO assignments follow the repository's `serial-motor-encoder-bench` worktree, specifically `firmware/serial_system_bench` and `firmware/encoder_pin_check`.

| ESP32-S3 | Connection |
| --- | --- |
| GPIO0 | Onboard BOOT button, active LOW |
| GPIO11, GPIO12 | MDD3A `M1A`, `M1B` for the left motor |
| GPIO13, GPIO14 | MDD3A `M2A`, `M2B` for the right motor |
| GPIO15, GPIO16 | Left encoder A, B |
| GPIO17, GPIO18 | Right encoder A, B |
| GND | Both encoder grounds and MDD3A logic GND |

- The MDD3A's `M1A/M1B` and `M2A/M2B` inputs use dual PWM. The default `L+` and `R+` bench polarity sends PWM to `M1A` and `M2A` while both B inputs stay LOW. All four inputs are LOW when stopped, which commands braking. With the wheels lifted, confirm that both wheels drive toward chassis-forward. If a mirrored motor runs backward, set its `k*ForwardUsesA` constant to `false` to select the other already-wired input. [Cytron's Arduino wiring guide](https://my.cytron.io/tutorial/getting-started-mdd3a-makerdrive-motor-driver-using-arduino), [MDD3A truth table, p. 3](https://cdn.robotshop.com/media/c/cyt/rb-cyt-260/pdf/cytron-3a-4-16v-dual-channel-dc-motor-driver-datasheet.pdf#page=4)
- The existing wiring guide calls for a common ground and 3.3 V-compatible A/B signals. Cytron lists a 3.3–5 V encoder supply for `SPG30E-GR56`. Confirm the label and connector pinout on your motors. For the listed encoder, use the ESP32 board's `3V3` supply. With A/B disconnected from the ESP32 and motor power off, turn each wheel slowly by hand and use a multimeter to verify that each encoder signal switches near 0 V and 3.3 V. Keep 5 V signals away from ESP32 GPIO. If the installed encoder requires a 5 V supply, check its output type and use suitable level shifting for 5 V push-pull outputs or a 3.3 V pull-up for compatible open-drain outputs. The sketch enables internal 3.3 V pull-ups on all four inputs. [Cytron encoder specifications](https://www.cytron.io/p-12v-37mm-dc-geared-motor-with-encoder-spg30e-gr56), [ESP32-S3 electrical specifications](https://documentation.espressif.com/esp32-s3_datasheet_en.pdf)
- Power the ESP32 from USB and leave the MDD3A `5V0` output disconnected. Keep motor power off while wiring, uploading, and resetting. This sketch drives the motor inputs LOW during setup. Use a reachable, independent motor-power cutoff for the powered test, including for the time before setup runs.

## Upload and run

1. Open `motor_encoder_test.ino` in Arduino IDE with **esp32 by Espressif Systems** and select your ESP32-S3 board. **ESP32S3 Dev Module** is the generic choice. Enable **USB CDC On Boot** for native USB, or disable it for a USB-to-UART bridge. Select the board's port and upload. Leave BOOT released during normal startup and reset. [Espressif Arduino board options](https://docs.espressif.com/projects/arduino-esp32/en/latest/guides/tools_menu.html), [ESP32-S3 boot modes](https://docs.espressif.com/projects/esptool/en/latest/esp32s3/advanced-topics/boot-mode-selection.html)
2. With motor power off and encoder power on, turn one wheel slowly by hand. Check that the correct pair of channels changes and that their phase order reverses when the wheel reverses.
3. Secure the chassis with both wheels clear of the bench. Enable motor power under supervision. After startup, release BOOT, then press and hold it for one second to run both motors. Release BOOT and briefly press it again to stop. Repeat as needed. A held button triggers only once. If a wheel stalls or moves the wrong way, stop the test and cut motor power before inspecting it.

For a compile-only check with Arduino CLI and the ESP32 core installed, run this from the repository root.

```sh
arduino-cli compile --fqbn esp32:esp32:esp32s3:CDCOnBoot=cdc,USBMode=hwcdc firmware/tests/motor_encoder_test
```

## Output modes

Set `kOutputMode` near the top of the sketch and upload again with motor power off. Match the viewer's baud setting to `kSerialBaud`. Plotter and Diagnostics default to **115200**. Events defaults to **921600** for higher throughput. If your USB-to-UART bridge garbles Events output, set `kSerialBaud` to **115200**, upload again, and turn the wheels slowly to avoid queue overflow. Native USB is preferable when capturing many edges.

The ESP32-S3 ROM sends its UART startup log at 115200 baud. At a different sketch baud rate, that brief startup burst can look garbled even when subsequent output is readable. With the default Plotter mode, look for continuous `Left_A`, `Left_B`, `Right_A`, and `Right_B` rows in Serial Monitor at 115200 after startup. [Espressif boot log reference](https://docs.espressif.com/projects/esptool/en/latest/esp32s3/advanced-topics/boot-mode-selection.html#boot-log)

| Mode | Viewer and readings |
| --- | --- |
| `Plotter` (default) | Use **Tools → Serial Plotter**. `Left_A`, `Left_B`, `Right_A`, and `Right_B` show the latest interrupt-captured levels in separate vertical bands every `kPlotIntervalMs` when the port can keep up. Turn a wheel slowly to inspect the signals. Faster edges can alias or fall between samples. |
| `Events` | Use Serial Monitor or a terminal that saves raw text. The CSV has `kind,time_us,Left_A,Left_B,Right_A,Right_B,dropped_events`. `initial` gives the starting levels. Each `edge` row represents a changed snapshot from a GPIO interrupt. Compare successive timestamps for pulse width, period, and A/B phase. If the header scrolled away before the port opened, use the column order above. |
| `Diagnostics` | Use Serial Monitor. Each report includes `pulses/edges` per channel, cumulative signed x4 `ticks`, net phase direction, signed output-shaft `rpm`, invalid transitions, and the dropped-event total. A pulse is one rising edge. Edge totals include both polarities. RPM and direction use the signed count change over the actual report interval. |

In Plotter mode, the default `kPlotChannelSpacing = 2` displays `Left_A` at 0–1, `Left_B` at 2–3, `Right_A` at 4–5, and `Right_B` at 6–7. The lower value in each band is LOW and the upper value is HIGH. Set `kPlotChannelSpacing = 0` and upload again to display raw 0/1 levels on a shared axis. Events CSV always uses raw 0/1 levels.

For each wheel, read the states in A/B order. `00 → 10 → 11 → 01 → 00` means A leads B and counts positive. `00 → 01 → 11 → 10 → 00` means B leads A and counts negative. Use a known physical rotation to map these signs to each wheel's forward direction. Only one bit should change per valid transition. Both channels should accumulate similar pulse counts on a steady run. Invalid transitions are observed two-bit jumps and can indicate noise or edges arriving too quickly for separate ISR snapshots.

`kLeftCountsPerOutputRev` and `kRightCountsPerOutputRev` default to **3584 x4 counts** per gearbox output revolution. This is provisional and assumes Cytron's 16 PPR means 16 cycles per channel per motor-shaft revolution with the nominal 56:1 reduction. Calibrate each wheel by slowly turning the unpowered output shaft a known number of full turns in one direction. Divide the absolute `ticks` change by the number of turns and use that value for its constant. [Cytron gear ratio and PPR](https://www.cytron.io/p-12v-37mm-dc-geared-motor-with-encoder-spg30e-gr56)

In Events mode, an increase in `dropped_events` marks a gap caused by a full queue. An `overflow` row reports a trailing gap if no new edge follows it. Discard timing measurements across a gap. Turn the wheels more slowly or increase serial throughput for a complete capture. ISR totals continue to update through queue overflow. Plotter and Diagnostics modes skip the event queue, so their intentional sampling produces no queue drops. The drop counter measures software queue losses. Transitions already merged before the GPIO snapshot, and losses after bytes reach the serial transport, cannot be counted. Microsecond timestamps mark ISR observations and include interrupt latency.
