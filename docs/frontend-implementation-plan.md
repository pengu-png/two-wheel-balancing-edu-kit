# BalanceLab frontend implementation plan

Repository assessment, 6 December 2026. The first deliverable is a four-section application shell around the working trainer. Live bench telemetry can support that work now. Physical balancing, firmware-confirmed safety supervision and controller deployment each need their own validation.

## 1. Establish the baseline

| Evidence inspected | What it means for implementation |
| --- | --- |
| The outer checkout at `ed38434` on `codex/motor-encoder-test` contains uncommitted frontend reliability, storage, CI and browser-test changes. | Review and retain these changes before selecting the frontend base. Starting from the bench branch alone would omit them. Keep both Git histories and the application path. |
| The Play redesign worktree at `295f374` has uncommitted changes to the student overview, its scoped styling and tests. | Review the robot-centered layout and tablet work as design inputs. Both drafts edit `App.tsx` and tests. Reconcile selected behavior with focused diffs. |
| The combined ESP32-S3 bench is at `939856f` on `codex/shared-dashboard`. The December bench handoff records one operator-confirmed direct Wi-Fi dashboard connection. | Use this revision as the hardware compatibility target. Older documents describing an empty firmware directory predate the bench work. Raw diagnostics and timed reconnect on the physical bench still need checks. |
| The application manifest and Vite configuration define a static React 19, TypeScript 5.8, Vite 6 application with Tailwind 4, Recharts 3 and Lucide. | Retain Vite. The brief assumes an existing Next.js application. The four sections, simulation and static hosting can all use the current build. |

Source references include the [application handoff](../balancedlab/BalanceLab-local-codex/balancelab/HANDOFF.md), [application scripts and dependencies](../balancedlab/BalanceLab-local-codex/balancelab/package.json), [architecture](architecture.md) and [dated verification record](development.md). For the firmware evidence, inspect `firmware/serial_system_bench/bench_wifi.cpp`, the adjacent sketch and README at outer commit `939856f`.

## 2. Reuse the working trainer

| Existing implementation | Reuse and gap |
| --- | --- |
| `RobotVisualizer`, `RealtimeChart`, `GraphExplorer`, `chartData.ts` | Share the SVG twin and timestamped charts across Overview, Telemetry and experiments. Keep missing readings unavailable and label frozen traces as historical. A chassis-accurate twin can follow mechanical validation. |
| `PIDControlPanel`, `StudentControls`, `useRobotCommands` | Keep a shared draft, explicit Apply, limits, confirmations and matched acknowledgements. Disable unsupported bench actions with a nearby explanation. |
| `LearningCards`, `MiniChallenges`, `StudentResults`, `Walkthrough`, `education.ts` | Reuse predictions, standardized pushes, recovery measures and comparison criteria. A sequenced curriculum and durable lesson progress are additions. |
| `useRecording`, `storage.ts` and results views | Keep sample-rate recording, legacy session reads, storage recovery and CSV/text exports. The current recorder requires a known applied PID. The bench rejects PID Apply, so live bench capture needs a distinct observation recording type. |
| `AccessibleDialog`, global emergency action and settings | Preserve keyboard focus, emergency access inside dialogs, recording locks and source management. Bring settings into the global shell. |

## 3. Frontend architecture

Keep one mounted `App` owning the active source, `useRobot`, commands, recording and PID draft. Section changes select presentation only. Keep reusable views in `src/components` and parsing, state, measurement and storage logic in `src/lib`. Start with a typed four-section selection using the existing navigation pattern. Add URL-backed navigation only if bookmarking or browser history becomes a requirement.

Retain the provider contract and wire format. Derive displayed values from source, connection freshness, field availability and documented device capabilities. Use an explicit read-only bench profile for this known firmware. An unknown device starts with unconfirmed capabilities. Review a versioned firmware capability contract separately before enabling new hardware actions. Settings should expose the active profile and endpoint.

For observation recordings, add a versioned representation that can express controller configuration as unknown and preserve source, device timestamps and units. The v1 loader and current summaries require a PID triple. Keep legacy data readable and original backups intact. Isolate observation and later Studio runs from PID challenge comparisons. Store lesson progress and theme preferences under separate keys. Storage is local to each browser origin.

## 4. Design foundation

Make the default shell light across every section. Define shared CSS tokens for canvas `#F7F8FC`, surface `#FFFFFF`, text `#1E293B`, primary `#6366F1`, telemetry `#0EA5E9`, learning `#0D9488`, advanced control `#A855F7`, warning `#F59E0B` and fault `#DC2626`. Define accessible text, border, focus and chart variants against both light and dark surfaces. Pair color with words, symbols or trace patterns. Make dark mode a global preference independent of section or lesson.

Start with shared spacing, type, card, button, status, chart legend and form styles. Build the Overview around the existing friendly SVG, with readings secondary to the robot. Give Telemetry more horizontal plot space and readable technical units. Use Plus Jakarta Sans, Inter and JetBrains Mono if suitable licensed local assets are available. Supply system fallbacks and keep the offline workflow. Review tablet chart order, mobile emergency access, reduced motion, keyboard focus and contrast in both themes.

## 5. Page restructuring

| Primary section | First useful release | Follow-on work |
| --- | --- | --- |
| Overview | Show the twin, source, freshness, pack voltage, reported state and quick links. Surface recent saved experiments and a clear empty state. | Read learning progress from completed activities. Distinguish a bench supply reading from battery state of charge. |
| Real-time Telemetry | Move Engineer Overview, explicit PID Apply, recording and results here. Plot measured tilt and labeled target, gyro rate and signed commanded PWM. Show field availability and acquisition status. | Add read-only encoder diagnostics, fault history, controller identity and measured loop timing when supported. Keep results, notes, overlays and exports accessible from the recording workflow. |
| Guided Learning | Move Play/Learn guidance, presets, experiment instructions, challenges and student results here. Pilot one complete proportional-control lesson. | Deliver robot components, equilibrium/feedback, P, I, D, PID tuning, disturbance rejection and advanced-control introduction. Use theory → interactive demonstration → guided experiment → challenge → evaluation. Award completion for explicit, reproducible criteria. |
| Advanced Control (Control Studio) | Show a simulation workspace with an editable controller, documented inputs and units, template, run/stop, response graph, baseline overlay and output console. | Add identified model revisions and further controller families in stages. Firmware deployment depends on the hardware milestones below. |

Keep Settings, connection management, source, BalanceGuard and the emergency action accessible from all four sections. Preserve beginner-friendly gain labels and engineering symbols where each helps. Resolve the old Play/Learn/Engineer selector as a presentation-depth preference if it is still needed. Avoid two competing primary navigation systems.

## 6. BalanceGuard integration

The live bench emits `DISARMED` even while BOOT triggers a physical motor pulse. Display controller state, signed PWM command and motor-supply feedback as three distinct readings. A zero PWM command or an open socket cannot establish the position of SW2. Until post-switch sensing exists, display motor supply as **Unknown**. Mark simulated safety states visibly.

Keep the emergency action visible, immediate and keyboard-accessible during pending operations and inside dialogs. On the current bench, identify the software stop as unsupported and direct the operator to SW2 for a physical pulse. On command-capable firmware, distinguish request sent, rejection, timeout, acknowledgement and fresh reported state. Loss of telemetry should mark physical state unknown, interrupt affected recordings and preserve a reason for the user. Distinguish browser-observed events from timestamped firmware faults.

Plan the firmware transitions as Initialising → Standby → Armed → Balancing. Only Balancing permits controller motor output. Stop or disarm removes that permission. Fault and Emergency Stop latch with output disabled. An explicit reset after the cause clears returns to Standby and requires separate manual arm and start. Review mappings for existing `DISARMED`, `STOPPED`, `FALLEN` and `ESTOP` before exposing new state names. Treat unknown or absent fields conservatively.

Firmware owns startup interlocks, output saturation, tilt/speed limits, numerical and deadline checks, sensor health, watchdogs, fault capture and any validated stall or low-voltage protection. The proposed ±8° arm window, ±15° warning, ±30° cutoff, 50% initial PWM ceiling, 200 Hz control loop, 100 ms heartbeat and 500 ms communication timeout are experiment proposals. Keep them out of live status and safety guarantees until measured and approved. The browser's existing two-second freshness and four-second acknowledgement timers serve the UI.

## 7. Simulation, fixtures and Control Studio

Keep the existing illustrative tilt model and `push-v1` behavior reproducible. It starts balancing, integrates in 5 ms steps and publishes at 20 Hz. The UI refreshes at 10 Hz while recording captures incoming samples. The simulator has no translational plant state. A model revision is required to teach displacement and velocity feedback. Use deterministic mocked transport for tests of stale data, missing fields, faults and rejected commands. Label any user-visible fixture replay and isolate it from live transport.

The first Studio exercise should compare an editable tilt/rate feedback law with baseline PID under the same initial state, disturbance, duration, timestep and actuator limits. Give the standalone simulation runner a bounded controller language with named inputs, explicit units, a finite output, cancellation and a per-run budget. Keep it detached from the live command provider. Version the plant, controller and scenario with each run. A worker can keep the UI responsive. Begin with an accessible text editor and local examples. Evaluate Monaco for editing and Pyodide for Python separately against keyboard use, offline assets, startup cost and execution isolation before adding either dependency.

After model identification, introduce displacement/velocity/tilt/angular-rate state feedback. Document state order, units, sign conventions, reference point, actuator input and sample period. LQR and pole placement can each produce gains for a predefined state-feedback controller. Cascade PID and sliding mode can follow as separate simulation lessons. MPC is a later experiment. Keep firmware deployment as a distinct stage for predefined validated controllers, followed by a separate feasibility review for restricted custom execution.

## 8. Hardware and firmware dependencies

| Available now | Required evidence before extending the UI |
| --- | --- |
| The AP dashboard stream at `/ws` sends device time, gravity-based pitch, fixed zero target, Y gyro, optional signed PWM and filtered pack voltage. Valid pitch is required for dashboard frames. | Label the zero target as the bench reference. Preserve missing IMU and stale behavior. The Wi-Fi publish rate does not establish control-loop frequency. |
| The separate `/bench` stream exposes left/right ticks, A/B levels, skipped transitions, three-axis IMU and pulse information. | Add a separate optional diagnostic parser. Correlate by device time, test diagnostics loss independently, and keep the primary connection intact. Establish wheel direction, counts per wheel revolution, gear ratio, wheel radius and timestamp behavior before reporting physical speed or displacement. |
| GPIO5 measures the 3S pack through 100 kΩ / 20 kΩ with 100 nF. Firmware retains the middle 12 of 16 samples. | Keep pack sensing and proposed post-SW2 sensing distinct. The proposed 47 kΩ / 10 kΩ divider is a separate, unvalidated circuit. Verify post-switch sensing, disarm on motor-supply loss and rearming after restoration on the actual board. |
| MDD3A bench output is exercised by physical BOOT pulses. Valid remote commands receive matching rejection acknowledgements. | Validate IMU mounting, gyro bias, state estimator, actuator signs, loop timing, sensor failures and the firmware safety supervisor before any balancing trials. Identify mass, center of mass, wheel geometry and actuator response for the final model. |
| The prototype design specifies SW1 for main battery power and SW2 for independent motor power. | Verify the actual PCB and chassis implement the switches, fuse/BMS path and accessible cutoff. Motor-supply state, watchdog results, fault codes and control authority require explicit firmware evidence. |

For a shared classroom dashboard, settle viewer versus operator authority and ownership of the heartbeat before live control. A viewer joining or leaving must not take control or reset a running test. Keep Vite development and preview loopback-only. A separately hosted static build, browser origin, ESP32 network mode and multi-client acceptance test are deployment decisions. The existing AP check covered one dashboard client.

## 9. Delivery order

| Reviewable change | Exit condition |
| --- | --- |
| 0. Reconcile the frontend baseline | Review the outer working changes and Play draft. Establish one tested base and identify the matching bench revision. Record which adopted checks belong to that base. |
| 1. Design foundation | Ship four navigation destinations, shared design tokens, light/dark shell and global controls. Verify navigation retains the socket, draft and active recording. |
| 2. Core dashboard | Ship Overview and Telemetry against the current bench contract, BalanceGuard status and unavailable states. Add observation recording and diagnostic parsing in individually reviewable changes. |
| 3. Guided Learning | Complete a P-control lesson end to end, verify progress and measured evaluation, then expand the remaining curriculum. |
| 4. Control Studio | Ship a simulation-only baseline comparison with a reproducible scenario, restricted editor, validation and console. Add four-state exercises once a suitable plant model is documented. |
| 5. Hardware integration | Validate the local controller and interlocks independently. Review a versioned capability and safety contract, then test supervised deployment of predefined parameters. Evaluate custom on-device execution separately. |

Use focused `codex/` branches and PRs from the reviewed outer baseline. The decisions needed for the first implementation review are which Play draft elements to adopt, whether presentation-depth controls still serve learners, and the initial read-only bench profile. Decisions about programming language, classroom operator ownership and physical controller limits can wait for their respective phases.

## 10. Tests and acceptance criteria

| Layer | Observable acceptance |
| --- | --- |
| Navigation and design | All four destinations work on desktop, tablet and mobile in both themes. Source, settings and emergency action remain reachable by keyboard and touch, including during dialogs. Focus restoration and reduced motion work. Changing section leaves socket count, applied/draft gains, samples and recording continuity intact. |
| Telemetry and storage | Exercise valid, malformed, partial, stale, disconnected and reconnected streams. Show unknown values for unavailable speed, frequency, faults and motor supply. A bench pulse can show signed PWM alongside DISARMED. Legacy recordings still load and export. Observation captures can be saved without inventing PID values. Quota and malformed storage preserve recoverable data. |
| Safety and commands | Test rejection, wrong ID, timeout, cancellation, late acknowledgement and loss of fresh state with mocked transport. Emergency requests bypass confirmation. A rejected stop cannot produce a stopped badge. A fresh telemetry frame alone cannot enable unsupported actions. Include simulated fault/reset/arm/start transitions. |
| Education and Studio | Complete a lesson, reload progress and inspect the underlying measured result. Preserve existing challenge eligibility and N/A for unsupported metrics. Compare identical scenarios twice for repeatability. Invalid input, missing state, nonfinite output, runaway computation or cancellation ends the Studio run without touching live transport. |
| Repository checks | On the selected baseline run locked install with Node 24 LTS, `npm test`, `npm run lint`, `npm run build` and `npm run test:browser`. Inspect desktop/tablet layouts and narrow-width emergency access. Keep browser tests on production preview with isolated storage and mocked live sockets. |
| Physical acceptance, recorded separately | First verify read-only AP reconnect, IMU loss, raw diagnostic frames and battery comparison at rest and under supervised load. Later validate switches, watchdogs, fault latching, disabled restart, measured loop timing and controller behavior on a secured rig before enabling any deployment workflow. |

This assessment used source and existing verification records. It introduced no runtime changes. A fresh frontend regression run and supervised hardware acceptance belong to the baseline and implementation milestones above.
