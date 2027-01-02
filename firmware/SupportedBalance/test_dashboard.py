import json
import socket
import unittest
from io import BytesIO
from wsproto import WSConnection, ConnectionType
from wsproto.events import Request, TextMessage
from dashboard import Dashboard, gains


class BridgeTest(unittest.TestCase):
    def test_limits(self):
        for bad in (True, -1, 15.01, .0001, float("nan"), "0"):
            self.assertIsNone(gains(dict(kp=1, ki=0, kd=bad)))
        self.assertEqual(gains(dict(kp=80, ki=10, kd=15)), "80.000 10.000 15.000")

    def test_fixture(self):
        d = Dashboard(0)
        self.addCleanup(d.listener.close)
        serial = BytesIO()
        client = WSConnection(ConnectionType.CLIENT)
        with socket.create_connection(d.listener.getsockname(), timeout=1) as sock:
            def exchange(event, armed=False):
                sock.sendall(client.send(event))
                d.sample(serial, [str(d.timestamp+20), "READY", "-", "0.1"] + ["0"]*10, armed)
                messages = []
                while not messages or messages[-1]["type"] != "telemetry":
                    client.receive_data(sock.recv(4096))
                    messages.extend(json.loads(e.data) for e in client.events() if isinstance(e, TextMessage))
                return messages
            req = Request(host=d.host, target="/", extra_headers=[(b"origin", b"http://127.0.0.1:5173")])
            self.assertEqual(exchange(req)[0]["angle_deg"], .1)
            self.addCleanup(d.client.close)
            def cmd(action):
                return TextMessage(data=json.dumps(dict(type="command", action=action, id=5,
                    parameters=dict(kp=1.5, ki=0, kd=.08))))
            self.assertFalse(exchange(cmd("arm"))[0]["ok"])
            self.assertFalse(exchange(cmd("pid"), True)[0]["ok"])
            self.assertEqual(len(exchange(cmd("pid"))), 1)
            self.assertEqual(serial.getvalue(), b"PID 1.500 0.000 0.080\n")
            self.assertFalse(d.confirmed)
            d.reply("OK PID 1.500 0.000 0.080")
            self.assertTrue(d.confirmed)
            client.receive_data(sock.recv(4096))
            self.assertEqual(json.loads(next(client.events()).data), dict(type="ack", id=5, ok=True, error=None))
            exchange(cmd("estop"))
            self.assertFalse(d.confirmed)
            self.assertEqual(d.stop_id, 5)
            self.assertTrue(serial.getvalue().endswith(b"!\n"))
