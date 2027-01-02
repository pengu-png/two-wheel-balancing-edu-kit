# BalanceLab preflight review — main at 5d3d297 + f1a4862

**Hold powered testing.** This review covers the repository and KiCad design. The actual harness, board revision, motor directions, rail voltages and shutdown behavior require physical inspection. No upload or powered test was performed.

## Wiring cross-check

| Function | PCB | BalanceLabDemo |
| --- | --- | --- |
| IMU | U2 SDA GPIO8, SCL GPIO9, INT GPIO10, 3.3 V | Matches SDA/SCL. Polls data ready. INT unused. Verify +Z up and rotation about Y. |
| M1 | GPIO11/12 → U3 1/2 | Matches left A/B. Confirm chassis side and polarity. |
| M2 | GPIO13/14 → U3 5/6 | Matches right A/B. Confirm chassis side and polarity. |
| Encoder 1 | J1 5/6 → GPIO15/16 | Matches left A/B. |
| Encoder 2 | J2 5/6 → GPIO17/18 | Matches right A/B. Both headers use 3 GND and 4 +3.3 V. Verify harness order. |
| Motor outputs | U3 7/8 and 11/12 are isolated from J1 and J2 pins 1/2 | Check external motor wiring. The PCB alone provides no output path to those header pins. |
| Battery | R4 100k and R3 20k sense switched VIN on GPIO4 | GPIO4 monitoring added after review. GPIO5 is unconnected on this revision. No battery protection in firmware. |
| Arm and toggle | GPIO7 and GPIO21 each terminate on a single isolated label | Neither implements a physical interlock. J4 switches supply separately. |

KiCad 10 reported zero schematic/PCB parity issues and zero unrouted connections within defined nets. ERC reported 26 errors and 11 warnings, including eight isolated motor labels, unused pins, power inputs and competing 3.3 V labels. DRC reported two edge-clearance errors on front copper dimensions (0.43 and 0.07 mm against 0.50 mm). The checked-in Gerber Edge.Cuts contains two outlines while the source has one. Confirm the actual fabricated revision before using it. Review the front copper dimensions and back copper perimeter rectangle before re-export. The [mechanical notes](../hardware/chassis/README.md) describe a separate U3 pigtail.

## Before upload

- [ ] With all power removed, check continuity and shorts against the table. Identify the actual MDD3A motor terminal wiring and both channel assignments. Verify that the driver supply and logic grounds match the assembly. U3 pin 3 (driver 5 V) is unconnected in the design.
- [ ] J3 is battery input, J4 connects battery positive to VIN, and J5 is directly on VIN/GND. VIN feeds U3 pin 9 and U5. U5 feeds the DevKit 5 V pin. D1 has its anode on +5 V and cathode on VIN. A USB-fed 5 V rail may therefore feed VIN. Verify isolation with instruments. Avoid concurrent USB power and external 5 V. For initial flashing use the detached DevKit on USB only.
- [ ] Establish a supervised, isolated serial commissioning arrangement. Use SAVE after verifying DRIVE settings, then check the restored settings on reboot. Confirm the independent cutoff removes driver power even with programming equipment connected.

## Before powered testing

- [ ] With driver power physically isolated, check the actual sensor orientation, stationary zero and wheel counts. Scope driver inputs during boot, reset, commanded stop, emergency stop, sensor fault, Wi-Fi loss and loop timeout. Verify they remain inactive before an authorized start.
- [ ] Use Settings → Tune ESP32 PID, one dashboard tab and /ws. Enter verified USB DRIVE limits and signs before applying gains. Reconnect after changing DRIVE if the UI still shows Synced. Apply and confirm, then verify the exact acknowledged values. A rejected edit can leave the prior gains active. Arm and Start are independent confirmations. Stop and disarm before retuning.
- [ ] A WebSocket pong proves transport connectivity only. Test a frozen UI separately. With the network lost during active control, the firmware clears its tuning flag. Reconnect and reapply gains after recovery. The timer callback depends on the ESP scheduler. Confirm independent shutdown under supervision.
- [ ] Verify direction on a restrained fixture and review operating limits, supply protection, regulator temperature and stability before free operation. The current controller targets zero pitch and provides no wheel position or speed feedback to the balance loop.

[Commissioning guide](../firmware/BalanceLabDemo/README.md) · [Espressif power options](https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.1.html#power-supply-options) · [Cytron MDD3A datasheet](https://cdn.robotshop.com/media/c/cyt/rb-cyt-260/pdf/cytron-3a-4-16v-dual-channel-dc-motor-driver-datasheet.pdf)
