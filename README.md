# Two-wheel Balancing Education Kit

Capstone project featuring BalanceLab, an educational control-system dashboard for a two-wheel balancing robot.

The current frontend is in [`balancedlab/BalanceLab-local-codex/balancelab`](balancedlab/BalanceLab-local-codex/balancelab). Its four sections share a simulator, SVG twin, PID controls, browser-local recordings and a read-only ESP32 WebSocket profile. See [the current roadmap](docs/roadmap.md), [Control Studio](docs/control-studio.md) and [classroom setup](docs/classroom.md).

## Run locally

Use Node.js 24.15 or newer in the 24.x LTS line and npm:

```sh
cd balancedlab/BalanceLab-local-codex/balancelab
npm ci
npm run dev
```

Run `npm test` and `npm run build` from the same directory to validate the frontend.

See the [BalanceLab README](balancedlab/BalanceLab-local-codex/balancelab/README.md) for features and the hardware protocol, and [local setup guide](balancedlab/BalanceLab-local-codex/balancelab/LOCAL_SETUP.md) for development instructions.

The [ESP32-S3 system bench](firmware/serial_system_bench/README.md) covers the MPU6050, MDD3A, wheel encoders, and battery voltage. Follow the bench guide for USB Serial or a direct Wi-Fi connection to BalanceLab. The operator confirmed that the direct Wi-Fi dashboard check worked on December 6. See the [shared-dashboard handoff](firmware/serial_system_bench/README.md#shared-dashboard-handoff) for the next phase.

## Development foundation

Read [the local workflow and verification report](docs/development.md), [feature roadmap](docs/roadmap.md), and [repository instructions](AGENTS.md) before continuing development.

Open this outer repository as your workspace and run Git here. The imported application retains a nested Git history; Git commands inside its folder target that separate repository. Both histories are preserved.

Current local verification covers frontend tests, lint, the production build and Chromium checks at three viewport sizes. See the milestone report for the specific bench and browser checks.

The complete application import `f42a71f` is verified on GitHub `main`. Setup changes are maintained on `codex/local-workflow` for pull-request review. Read [repository ownership and the proposed layout](docs/repository-structure.md) before consolidating Git history. The prepared [Frontend CI workflow](.github/workflows/frontend-ci.yml) runs tests, lint, the production build and Chromium browser workflows for pull requests into `main`; its first GitHub-hosted run is pending.
