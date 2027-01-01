import io
import json
import os
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlencode

import remote

DEVICE = "1" * 32
STATE = dict(id="first", playing=True, ready=True, speed=1, position=1000, duration=120000,
             shuffle=False, repeat=0, queueIndex=0, queueVersion=1, occurrence=0, previousMode="auto")
POLL = dict(op="poll", device=DEVICE, sequence=1, state=json.dumps(STATE), platform="Linux")
SEND = dict(op="send", device=DEVICE, command="next")


class RemoteTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "access.json"
        self.path.write_text('{"result":[{"userName":"Alice"},{"userName":"Bob"}]}')
        self.app = remote.create_app("http://navidrome:4533", self.path)
        auth = patch.object(remote, "authenticate", side_effect=lambda url, form: form["u"])
        auth.start()
        self.addCleanup(auth.stop)

    def call(self, user="Alice", status=200, **args):
        body = urlencode(dict(u=user, s="0"*32, t="e"*32, **args)).encode()
        env = dict(PATH_INFO=remote.PATH, REQUEST_METHOD="POST", CONTENT_LENGTH=str(len(body)),
                   CONTENT_TYPE="application/x-www-form-urlencoded", **{"wsgi.input": io.BytesIO(body)})
        def start(code, headers):
            self.assertEqual(int(code[:3]), status)
            self.assertIn("no-store", dict(headers)["Cache-Control"])
        return json.loads(self.app(env, start)[0])["subsonic-response"].get("remote")

    def test_isolation_and_leave(self):
        self.call(**POLL)
        self.assertEqual(self.call("Bob", op="list")["devices"], [])
        self.call("Bob", 409, **SEND)
        self.call("Bob", op="leave", device=DEVICE)
        self.assertEqual(self.call(op="list")["devices"][0]["id"], "first")
        self.call(op="leave", device=DEVICE)
        self.assertEqual(self.call(op="list")["devices"], [])

    def test_fail_closed(self):
        self.call("Eve", 403, op="list")
        self.call(status=400, **dict(SEND, command="shell"))
        self.call(status=400, **dict(POLL, device="invalid"))
        os.utime(self.path, (0, 0))
        self.call(status=503, op="list")
        self.path.unlink()
        self.call(status=503, op="list")

    def test_handoff_ack_and_no_replay(self):
        self.call(**POLL)
        with ThreadPoolExecutor(2) as pool:
            sent = pool.submit(self.call, **SEND)
            cmd = self.call(**POLL)
            self.assertEqual(cmd["command"], "next")
            self.call(status=409, **SEND)
            ack = pool.submit(self.call, **dict(POLL, sequence=2, state=json.dumps(dict(STATE, id="second")), ack=cmd["serial"]))
            self.assertEqual(sent.result(timeout=3)["player"]["id"], "second")
            self.call(op="leave", device=DEVICE)
            self.assertEqual(ack.result(timeout=1), {})

    def test_offline_command_expires(self):
        with patch.object(remote, "COMMAND_TTL", 0.02), patch.object(remote, "POLL", 0.02):
            self.call(**POLL)
            self.call(status=409, **SEND)
            self.assertEqual(self.call(**POLL), {})

    def test_stale_player_expires(self):
        with patch.object(time, "monotonic", return_value=100):
            self.call(**POLL)
        with patch.object(time, "monotonic", return_value=113):
            self.assertEqual(self.call(op="list")["devices"], [])

    def test_watch_position_and_ignore_late_update(self):
        with patch.object(time, "monotonic", return_value=100):
            self.call(**POLL)
        with patch.object(time, "monotonic", return_value=102):
            self.assertEqual(self.call(op="watch", device=DEVICE, sequence=0)["player"]["position"], 3000)
            paused = dict(STATE, playing=False, position=5000)
            self.call(**dict(POLL, op="publish", sequence=3, state=json.dumps(paused)))
            self.call(**dict(POLL, op="publish", sequence=2))
        with patch.object(time, "monotonic", return_value=105):
            self.assertEqual(self.call(op="watch", device=DEVICE, sequence=2)["player"]["position"], 5000)
            self.assertIsNone(self.call("Bob", op="watch", device=DEVICE, sequence=0)["player"])

    def test_invalid_state_and_oversized_queue(self):
        for bad in [dict(speed=3), dict(position=-1), dict(shuffle="yes"), dict(repeat=3)]:
            self.call(status=400, **dict(POLL, state=json.dumps(dict(STATE, **bad))))
        self.call(status=400, **dict(SEND, command="queue", args=json.dumps({"ids": ["a"]*30001})))

    def test_remote_queue_only_in_matching_command_response(self):
        self.call(**POLL)
        with ThreadPoolExecutor(2) as pool:
            sent = pool.submit(self.call, **dict(SEND, command="queueIds", args='{"version":1}'))
            cmd = self.call(**POLL)
            self.assertEqual(cmd["args"], {"version": 1})
            ack = pool.submit(self.call, **dict(POLL, sequence=2, ack=cmd["serial"], result='{"ids":["a","b","a"]}'))
            self.assertEqual(sent.result(timeout=3)["result"]["ids"], ["a", "b", "a"])
            self.assertNotIn("ids", self.call(op="list")["devices"][0])
            self.call(op="leave", device=DEVICE)
            self.assertEqual(ack.result(timeout=1), {})
