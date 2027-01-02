import unittest
from unittest.mock import Mock
from setup_honor import provision


class SetupTest(unittest.TestCase):
    def test_join_and_reuse(self):
        for first in (True, False):
            board = Mock()
            banner = [b"USB setup: send WIFI followed by a space"] if first else []
            board.readline.side_effect = banner + [
                b"Joining HONOR X9d1", b"Dashboard URL: ws://balancelab.local:81/test",
                b"IP fallback: ws://10.0.0.5:81/test", b"Supported DRY self-tests PASS"]
            output = []
            provision(board, lambda _: "test-only", output.append)
            if first:
                board.write.assert_called_once_with(b"WIFI test-only\n")
            else:
                board.write.assert_not_called()
            self.assertNotIn("test-only", str(output))
            self.assertIn("balancelab.local", str(output))

    def test_wrong_sketch_and_invalid_input(self):
        board = Mock()
        board.readline.return_value = b"Supported DRIVE self-tests PASS"
        with self.assertRaises(RuntimeError):
            provision(board, clock=Mock(side_effect=[0, 1, 36]))
        board.readline.return_value = b"USB setup: send WIFI followed by a space"
        with self.assertRaises(ValueError):
            provision(board, lambda _: "invalid\nline")
        board.write.assert_not_called()
