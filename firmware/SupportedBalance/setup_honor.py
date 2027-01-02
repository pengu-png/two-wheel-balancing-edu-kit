"""Provision the phone hotspot over USB without writing the password to disk."""
import getpass
import re
import time

import serial


def provision(board, prompt=getpass.getpass, report=print, clock=time.monotonic):
    deadline = clock() + 35
    sent = found = False
    while clock() < deadline:
        line = board.readline().decode("ascii", "replace").strip()
        if line.startswith("USB setup: send WIFI "):
            if sent:
                raise RuntimeError("Join failed. Check the password and 2.4 GHz band, then retry.")
            password = prompt("HONOR X9d1 password (hidden): ")
            if not re.fullmatch(r"[ -~]{8,63}", password):
                raise ValueError("Use 8-63 printable ASCII characters.")
            board.write(b"WIFI " + password.encode("ascii") + b"\n")
            del password
            sent = True
            deadline = clock() + 30
        elif line.startswith(("Dashboard URL: ws://", "IP fallback: ws://")):
            report(line)
            found = True
        elif found and line.startswith("Supported "):
            report(line)
            return
        elif line.startswith("Joining "):
            report(line)
        elif line.startswith("Join failed."):
            report(line)
    raise RuntimeError("No startup confirmation. Check the sketch, serial port and hotspot.")


if __name__ == "__main__":
    print("Disconnect motor power, secure upright and close Arduino Serial Monitor.")
    print("Only proceed with the updated SupportedBalance sketch on the selected board.")
    port = input("USB port [COM10], or Ctrl+C to cancel: ").strip().upper() or "COM10"
    if not re.fullmatch(r"COM[0-9]+", port):
        raise SystemExit("Expected a COM port.")
    print("If there is no output, press ESP32 EN once. Keep the URLs private.")
    try:
        with serial.Serial(port, 115200, timeout=.5, write_timeout=1) as board:
            provision(board)
    except (ValueError, RuntimeError, serial.SerialException) as error:
        raise SystemExit(str(error))
