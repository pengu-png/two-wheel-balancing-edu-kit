# Milestone 7 · Experiment comparison and reporting

In **Advanced Control → Control Studio**, run a controller and save the result with a name. In **Experiment Library**, select up to four named experiments. Compare the pitch overlays and measured RMS tilt, RMS motor duty, target crossings and recovery after the push. Use **Use controller** to reopen an expression in the current editor tab.

A Studio record captures the executed expression, baseline gains, model parameters, scenario identifier, both traces and elapsed time. Changes to the expression after execution are separate from that saved record. Stopped runs and falls retain their elapsed time for inspection. Validation errors leave the trial in the console. Complete runs earn the matched-conditions label only when their scenario, plant parameters and baseline gains agree. Recovery uses the recorded samples after the push and requires at least two final seconds within ±2° and ±3°/s. When this condition cannot be measured, the report shows Unavailable.

- **Download report** creates a text report containing each selected trial, settings, measurements and response outcome.
- **CSV traces** exports both the candidate and baseline samples for one run.
- **JSON run** keeps the complete record for external analysis.

Records are local to the current browser origin. Opening the library from Real-time Telemetry gives access to the same saved Studio experiments. The existing Recordings view continues to hold dashboard recordings and bench observations. The Studio library currently holds up to 32 runs. If local storage is unreadable, the library offers a backup and Studio can still export the current run as JSON. Reports and recordings can be passed between students as files.
