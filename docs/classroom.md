# Milestone 8 · Shared classroom dashboard

The production classroom server hosts a read-only dashboard for one configured ESP32. It shares one upstream WebSocket connection with up to 32 viewers. The device name, data source, connection status and observer count appear in the header. The cards show controller state, commanded PWM and physical motor supply independently. The room marks stale data after two seconds, hides current readings until valid samples resume and reconnects after upstream disconnects.

## Run locally

Open terminals in the BalanceLab app directory. Build with `npm run build`, start `npm run virtual`, then start `npm run classroom` in a separate terminal. Open `http://127.0.0.1:8080/classroom` in two browser windows. Enter `pause`, `normal` and `disconnect` in the emulator terminal to check room recovery.

## Serve a classroom on a trusted LAN

Choose the instructor computer's private IPv4 address on the intended classroom network. Start the production room with that exact address. For example, if it is 192.168.1.20, run:

```text
npm run classroom -- --host 192.168.1.20 --port 8080 --device "BalanceLab Virtual"
```

Share the printed URL with students on the same trusted network. Access depends on the classroom network allowing devices to reach one another and your computer allowing inbound TCP on the configured port. The Node server uses HTTP, so restrict it to the trusted lab network. It has no student accounts or authentication. Development and preview use loopback.

When a physical bench is reachable from the host, select it explicitly. For example:

```text
npm run classroom -- --host 192.168.1.20 --source physical --device "BalanceLab Bench 01" --upstream ws://192.168.1.42:81/ws
```

Replace both addresses with the host and ESP32 addresses for that network. The host needs a route to the ESP32. The existing access-point sketch can be used with a host that is connected to that AP and reachable by the intended viewers. A station-mode ESP32 build for the lab router is a separate firmware task.

## Verification and limits

Production browser tests open two independent viewer sessions, check the one upstream connection, inject silence and disconnects, and verify that viewer commands are rejected with zero messages forwarded upstream. The relay serves the compiled build and only allows viewer WebSockets from its own room origin. It checks the configured source against the virtual marker and relays the supported telemetry fields. This is a single-room observer service with device selection at launch. Saved experiments, grades and class rosters are outside its scope.

On the intended LAN, open the room on two separate devices and check source labels, observer counts, freshness and recovery with the target ESP32. That physical test remains pending.
