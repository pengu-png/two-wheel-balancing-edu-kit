# Milestone 6 · Advanced Control Studio

Select **Simulation → Advanced Control**. Choose PID and press Run. The two curves should coincide. Try the PD tab, reduce the rate coefficient and inspect upright crossings. Select Restore example to recover the original expression. The editor retains separate drafts per tab until reload.

## C++17 simulations

Select PD check, Bang-bang, State feedback, Cascaded or Fuzzy. The editor takes a C++17 function returning signed duty for both wheels.

```cpp
float update(const RobotState& s) {
    return 3.84f * s.pitch_deg + 0.336f * s.rate_deg_s;
}
```

The adapter supplies float fields pitch_deg, rate_deg_s, position_m, speed_m_s, time_s and dt_s. Positive pitch means leaning forward. The clamp(value, low, high) helper is available. Use static local variables to retain algorithm state across 5 ms calls. Each new trial starts a new instance.

**Compile & Run** loads the local YoWASP Clang and LLD toolchain into a Web Worker. This adds about 104 MB of assets to the build. The compiler targets freestanding WebAssembly with no host imports. Budget limits are 8,192 source characters, 45 seconds for compilation and two seconds for trial computation. The 4 MiB linear memory cap applies to the controller. Compiler memory use can be substantially higher. Stop terminates the worker or replay. The Studio plays the precomputed results on the same clock as the expression trials. Keep the compiler directory beside the production assets. Classroom viewers use the read-only dashboard.

**PD check** reproduces the PD expression. **Bang-bang** uses fixed 20% duty outside a one-degree deadband. Its initial settings hit the 40° fall limit before the scheduled push. **State feedback** adds position and speed terms. **Cascaded** sets a target lean from speed error. **Fuzzy** blends bounded pitch and rate rules. All values are simulation examples. Use JSON or CSV to compare axle position after the same disturbance.

The Experiment Library stores C++ source with the cpp17 language marker. Use controller reopens the saved source. Earlier entries without a language marker open as expressions. Only explicit compilation runs the C++ code.

## Write an expression

Enter one expression for signed motor duty in percent. For example, try `3.84 * pitch + 0.336 * rate`. Use decimal numbers, parentheses, unary minus and the operators `+ - * /`. Inputs are case-sensitive.

| Input | Meaning |
| --- | --- |
| pitch | Lean from upright in degrees, positive forward |
| rate | Pitch rate in degrees per second |
| integral | Accumulated pitch in degree-seconds, bounded to ±15 |
| position | Axle displacement in metres |
| speed | Forward speed in metres per second |
| time | Elapsed model seconds |

The parser accepts up to 512 characters and 96 tokens. Its grammar excludes function calls, loops, assignment, property access and network operations. Each expression runs at most 1,200 times. Missing inputs, invalid syntax, nonfinite arithmetic and division by zero abort execution. Finite requests are clamped to ±100%. The default model uses anti-windup for positive pitch feedback.

## Compare a trial

The Studio creates two independent instances of the [estimated pendulum](physics.md). Both start at 8° from rest. Each advances in 5 ms steps. After the 2 s sample both receive +8° and +3°/s. Simulation ends at 6 s or when the candidate reaches the 40° fall boundary. Fixed defaults make reruns comparable across dashboard settings. The baseline uses Kp 32, Ki 0.8 and Kd 4.2 with the model's educational scaling.

The twin shows the candidate. The graph overlays both responses at 50 ms intervals plus the final fall sample. RMS tilt, RMS commanded duty and crossings use those samples. Crossings use the shared ±0.5° deadband. The saturation counter uses every 5 ms request exceeding the duty bound. Partial traces cover only the elapsed interval.

Stop or leave the section to cancel and retain the latest displayed comparison. Reset trial clears results. Emergency stop also stops the dashboard simulation. The dashboard recorder continues to capture the shared provider. Use **Export run** for a standalone JSON file containing the executed expression, model and scenario identifiers, numerical parameters, baseline gains, timing, limit count and both traces. The editor runs locally and supports simulation only.
