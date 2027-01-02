"""Single local BalanceLab client. Only the fixture monitor owns the serial port."""
import json
import socket
import time
from wsproto import WSConnection, ConnectionType
from wsproto.events import Request, AcceptConnection, TextMessage, Ping

STATES = dict(WAIT="DISARMED", READY="DISARMED", SETTLING="ARMED",
              VERIFY="ARMED", ACTIVE="BALANCING", STOPPED="STOPPED")


def gains(params):
    if not isinstance(params, dict):
        return None
    values = [params.get(k) for k in ("kp", "ki", "kd")]
    for value, limit in zip(values, (80, 10, 15)):
        if type(value) not in (int, float) or not 0 <= value <= limit or round(value, 3) != value:
            return None
    return " ".join(f"{v:.3f}" for v in values)


class Dashboard:
    client = pending = None
    connected = confirmed = False
    stop_id = None
    timestamp = -1

    def __init__(self, port=8788):
        self.listener = socket.create_server(("127.0.0.1", port))
        self.listener.setblocking(False)
        self.host = f"127.0.0.1:{self.listener.getsockname()[1]}"
        print(f"BalanceLab ws://{self.host}/ - Apply PID before keyboard arm")

    def send(self, event):
        data = self.ws.send(event)
        if self.client.send(data) != len(data):
            raise RuntimeError("dashboard backpressure")

    def message(self, **data):
        self.send(TextMessage(data=json.dumps(data, allow_nan=False)))

    def ack(self, ident, error=None):
        self.message(type="ack", id=ident, ok=error is None, error=error)

    def command(self, serial, cmd, idle):
        if not isinstance(cmd, dict) or cmd.get("type") != "command":
            return
        ident = cmd.get("id")
        if type(ident) is not int or not 0 <= ident <= 0xffffffff:
            return
        if cmd.get("action") in ("stop", "estop", "disarm"):
            serial.write(b"!\n")
            self.confirmed = False
            self.pending = None
            self.stop_id = ident
            return
        if cmd.get("action") != "pid":
            return self.ack(ident, "Only PID and stop are available. Arm locally.")
        value = gains(cmd.get("parameters"))
        if not value or not idle or self.pending or self.stop_id is not None:
            return self.ack(ident, "Requires idle fixture, Kp 0–80, Ki 0–10, Kd 0–15, max 3 decimals.")
        self.confirmed = False
        self.pending = (ident, "OK PID " + value, time.monotonic() + 1)
        serial.write(("PID " + value + "\n").encode("ascii"))

    def reply(self, line):
        if self.pending and line.startswith(("OK PID ", "ERR ")):
            ident, expected, deadline = self.pending
            if line != expected or time.monotonic() >= deadline:
                self.ack(ident, "Firmware PID mismatch or rejection")
                raise RuntimeError(line)
            self.pending = None
            self.confirmed = True
            print("Firmware confirmed", line)
            self.ack(ident)

    def sample(self, serial, fields, armed):
        t, state = int(fields[0]), fields[1]
        if t <= self.timestamp:
            raise RuntimeError("Repeated or out-of-order fixture time")
        self.timestamp = t
        if self.pending and time.monotonic() >= self.pending[2]:
            raise RuntimeError("No firmware PID acknowledgement")
        if not self.client:
            try:
                self.client, _ = self.listener.accept()
            except BlockingIOError:
                return
            self.client.setblocking(False)
            self.ws = WSConnection(ConnectionType.SERVER)
        try:
            chunk = self.client.recv(4096)
        except BlockingIOError:
            chunk = None
        if chunk == b"":
            raise RuntimeError("Dashboard disconnected")
        if chunk:
            self.ws.receive_data(chunk)
            for event in self.ws.events():
                if isinstance(event, Request):
                    origins = [v for k, v in event.extra_headers if k.lower() == b"origin"]
                    if event.host != self.host or event.target != "/" or origins not in (
                            [b"http://127.0.0.1:5173"], [b"http://127.0.0.1:4173"]):
                        self.client.close()
                        self.client = None
                        return
                    self.send(AcceptConnection())
                    self.connected = True
                elif isinstance(event, Ping):
                    self.send(event.response())
                elif isinstance(event, TextMessage) and event.message_finished and len(event.data) <= 512:
                    self.command(serial, json.loads(event.data), not armed and state in ("READY", "WAIT"))
                else:
                    raise RuntimeError("Dashboard closed or invalid frame")
        if self.connected:
            if self.stop_id is not None and state == "STOPPED":
                self.ack(self.stop_id)
                self.stop_id = None
            self.message(type="telemetry", timestamp_ms=t, angle_deg=float(fields[3]),
                         angular_velocity_dps=float(fields[11]), target_deg=0, state=STATES[state])
