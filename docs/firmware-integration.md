# ESP32 integration readiness

The user supplied the initial hardware inventory on 2026-11-17. This historical inventory predates the [experimental controller](../firmware/BalanceLabDemo/README.md). Use its commissioning guide for current wiring assumptions and checks. The frontend's device label is a presentation label, not independently verified hardware identification. Do not infer pin assignments or safe gain limits from it. This document prepares integration; it does not certify safety or authorize motor-enabled testing.

## Inventory required before implementation

| Item | Current evidence | Required record |
| --- | --- | --- |
| Board | User: ESP32-S3 development board | Exact module/board variant, revision, flash capacity |
| IMU | User: MPU6050 | Bus wiring, address, sample rate, mounting axes and calibration |
| Motor driver | User: MDD3A | Verified interface, enable/brake behavior, current limits |
| Motors | User: 12 V DC geared motors with built-in encoders | Exact model, gear ratio, direction and mechanical wheel dimensions |
| Power | Unknown | Battery chemistry/voltage, regulator, fusing and isolation |
| Encoders | User: 16 PPR, built into motors | Voltage/interface, channels, counting convention and shaft reference; verify before deriving wheel distance |
| Wiring | User: ESP32-S3 pinout not decided | Reviewed pin map, boot-pin constraints, grounds and physical stop wiring |
| Firmware/toolchain | Experimental BalanceLabDemo sketch | Framework, reproducible build/flash steps and source revision |
| Supervision | Not recorded | Responsible supervisor, test fixture and independent stop procedure |

The motor's 12 V rating does not establish the actual power-supply/battery configuration. Encoder presence does not establish implemented position measurement. Obtain exact board/module identification, motor/encoder documentation and measured signal levels before selecting pins or designing firmware. Do not assume whether 16 PPR refers to the motor shaft or geared output, or whether it includes quadrature counting.

## Ownership and unchanged protocol

The ESP32 must acquire/calibrate sensors, run the fast balance loop, validate gain/state limits, drive motors and implement watchdog/physical-stop behavior independently of the browser. Browser disconnect or reload must not disable firmware safety. Select actual control rates and safe gains from hardware evidence, not simulator defaults.

Use the existing application README and `src/lib/types.ts` as the wire contract:

- Telemetry requires `type: telemetry`, finite nonnegative `timestamp_ms`, finite `angle_deg` and `target_deg`. Optional measurements must be real readings or omitted. Publish actual controller state.
- Commands retain `type: command`, numeric `id`, existing `action`, and optional PID `parameters`. Acknowledge with the matching ID and `ok: true` only after applying; rejected commands return `ok: false` and a useful error.
- The browser considers telemetry stale after two seconds and acknowledgement missing after four seconds. Firmware safety deadlines must be chosen independently for the actual robot.
- Timestamp requirement: strictly increasing device-relative milliseconds within a connection. On reboot or clock reset, close the connection and require a new connection/recording. Test this behavior explicitly. The current frontend parser does not enforce timestamp ordering; challenge comparison eligibility does. Changing parser policy or the protocol requires separate review.
- Preserve existing actions. Pushes and `push-v1` challenges remain Simulation-only. Do not add physical disturbance or travel behavior.

## Validation gates

Record firmware revision, hardware configuration, test input, expected/observed result and evidence for each gate. Leave unperformed checks unchecked.

1. **Host mocks:** exercise invalid telemetry, absent optional fields, matched/unmatched/rejected/late acknowledgements, timeout, stale data, disconnect and reconnect. Assert applied gains remain unchanged until success; no fabricated live measurements appear.
2. **Motor-disabled device:** disconnect motor power or use the reviewed independent disable mechanism. Verify units/signs and IMU orientation, actual timestamps, reboot/reconnect, message rate, command rejection, acknowledgement timing and disconnect handling. Verify physical stop and watchdog behavior at firmware outputs using suitable instruments.
3. **Supervised powered fixture:** only after inventory and safety review, verify direction, output bounds, fall handling, stop/disarm/reset, watchdog, browser/network loss and independent physical stop with the robot restrained as appropriate to the supervisor's procedure.
4. **Measured experiments:** only after preceding gates pass, record real sessions with identified gains and conditions. Do not claim simulator fidelity or controller improvement without comparable measured evidence.

Frontend tests cannot establish physical safety, stable hardware gains, TLS/device reachability or browser local-network permissions. Hardware implementation and motor-enabled checks remain blocked on the inventory and supervision above.
