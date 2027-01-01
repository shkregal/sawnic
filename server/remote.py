"""Sawnic Connect transport for the Navidrome plugin. Run one threaded worker."""
import http.client
import json
import os
import re
import secrets
import threading
import time
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

PATH = "/rest/sawnicConnect.view"
COMMANDS = {"play", "pause", "prev", "next", "seek", "repeat", "shuffle",
            "queue", "queueIds", "editQueue", "playAt"}
POLL = 7
COMMAND_TTL = 2.5


def authenticate(upstream, form):
    # Only the operator's internal Navidrome endpoint receives credentials.
    # getUser returns the authenticated user's canonical spelling on 0.66.
    url = urlsplit(upstream)
    if url.scheme not in ("http", "https") or not url.hostname:
        raise ValueError("Invalid upstream")
    connection = http.client.HTTPSConnection if url.scheme == "https" else http.client.HTTPConnection
    body = urlencode(dict(u=form["u"], username=form["u"], s=form["s"], t=form["t"],
                          c="Sawnic", v="1.16.1", f="json"))
    with closing(connection(url.hostname, url.port, timeout=3)) as conn:
        conn.request("POST", url.path.rstrip("/") + "/rest/getUser.view", body,
                     {"Content-Type": "application/x-www-form-urlencoded"})
        res = conn.getresponse()
        if res.status in (401, 403):
            raise PermissionError
        if res.status != 200:
            raise OSError("Upstream unavailable")
        result = json.loads(res.read(1024 * 1024))["subsonic-response"]
    if result["status"] != "ok":
        raise PermissionError
    return result["user"]["username"]


def check_access(path, user):
    # Open first so the timestamp and contents refer to the same atomic update.
    with path.open("rb") as stream:
        if not 0 <= time.time() - os.fstat(stream.fileno()).st_mtime <= 40:
            raise OSError("Plugin inactive")
        access = json.load(stream)
    if access.get("error"):
        raise OSError("Plugin unavailable")
    if not any(row["userName"] == user for row in access.get("result", [])):
        raise PermissionError


@dataclass
class Player:
    state: dict
    seen: float
    pending: str = ""
    command: str = ""
    expires: float = 0
    ack: str = ""
    args: dict | None = None
    result: dict | None = None
    sequence: int = 0

    def snapshot(self):
        state = self.state.copy()
        if state["playing"] and state["ready"]:
            elapsed = max(0, time.monotonic() - self.seen)
            state["position"] += round(1000 * elapsed * state["speed"])
            if state["duration"]:
                state["position"] = min(state["duration"], state["position"])
        return dict(state, sequence=self.sequence)


def read_state(form):
    data = json.loads(form["state"])
    if not isinstance(data, dict):
        raise ValueError
    state = {k: data[k] for k in ("id", "playing", "ready", "speed", "position",
             "duration", "shuffle", "repeat", "queueIndex", "queueVersion", "occurrence", "previousMode")}
    if not isinstance(state["id"], str) or not 0 < len(state["id"]) <= 512:
        raise ValueError
    if not all(type(state[k]) is bool for k in ("playing", "ready", "shuffle")):
        raise ValueError
    for k in ("position", "duration", "queueIndex", "queueVersion", "repeat", "occurrence"):
        if type(state[k]) is not int or not 0 <= state[k] <= 2**53-1:
            raise ValueError
    if type(state["speed"]) not in (int, float) or not 0.5 <= state["speed"] <= 2:
        raise ValueError
    if state["repeat"] > 2 or state["previousMode"] not in ("auto", "restart", "previous"):
        raise ValueError
    if form["platform"] not in ("Linux", "Windows", "macOS"):
        raise ValueError
    return dict(state, platform=form["platform"], device=form["device"])


def valid_queue(ids):
    return isinstance(ids, list) and 0 < len(ids) <= 30000 and all(
        isinstance(x, str) and 0 < len(x) <= 512 for x in ids)


class Relay:
    def __init__(self):
        self.lock = threading.Condition()
        self.players = {}
        self.slots = threading.BoundedSemaphore(16)

    def poll(self, key, form, now):
        player = self.players.get(key)
        if form["op"] == "leave":
            self.players.pop(key, None)
            self.lock.notify_all()
            return {}
        state = read_state(form)
        sequence = int(form["sequence"])
        if not 0 < sequence < 2**53:
            raise ValueError
        if not player and form["op"] == "publish":
            return {}
        if not player:
            if len(self.players) >= 16 or sum(k[0] == key[0] for k in self.players) >= 4:
                raise BlockingIOError
            self.players[key] = Player(state, now, sequence=sequence)
            return {}
        if sequence > player.sequence:
            player.seen, player.state, player.sequence = now, state, sequence
            self.lock.notify_all()
        if form["op"] == "publish":
            return {}
        if player.pending and form.get("ack") == player.pending:
            result = json.loads(form.get("result", "{}"))
            if not isinstance(result, dict) or ("ids" in result and not valid_queue(result["ids"])):
                raise ValueError
            player.result = result
            player.ack = player.pending
            self.lock.notify_all()
        self.lock.wait_for(lambda: player.command or self.players.get(key) is not player, timeout=POLL)
        if self.players.get(key) is player and player.command and time.monotonic() < player.expires:
            # Hand off once. A lost response must never skip two tracks.
            command, player.command = player.command, ""
            return dict(command=command, serial=player.pending, args=player.args)
        player.command = ""
        return {}

    def exchange(self, user, form):
        with self.lock:
            now = time.monotonic()
            for key, p in list(self.players.items()):
                if now - p.seen > POLL + 5:
                    del self.players[key]
            if form["op"] == "list":
                return {"devices": [p.snapshot() for (owner, _), p in self.players.items() if user == owner]}
            key = (user, form["device"])
            if not re.fullmatch("[0-9a-f]{32}", key[1]):
                raise ValueError
            if form["op"] in ("poll", "publish", "leave"):
                return self.poll(key, form, now)
            player = self.players.get(key)
            if form["op"] == "watch":
                sequence = int(form["sequence"])
                if player:
                    self.lock.wait_for(lambda: player.sequence > sequence or self.players.get(key) is not player,
                                       timeout=4)
                if not player or self.players.get(key) is not player or time.monotonic() - player.seen > POLL + 5:
                    return {"player": None}
                return {"player": player.snapshot()}
            if form["op"] != "send" or form["command"] not in COMMANDS:
                raise ValueError
            args = json.loads(form.get("args", "{}"))
            if not isinstance(args, dict) or ("ids" in args and not valid_queue(args["ids"])):
                raise ValueError
            if not player or player.pending:
                raise BlockingIOError
            player.args, player.result = args, None
            serial = secrets.token_hex(12)
            player.pending, player.command = serial, form["command"]
            player.expires = now + COMMAND_TTL
            self.lock.notify_all()
            self.lock.wait_for(lambda: player.ack == serial or self.players.get(key) is not player,
                               timeout=COMMAND_TTL)
            player.pending, player.args = "", None
            if player.ack != serial:
                player.pending, player.command = "", ""
                raise BlockingIOError
            result, player.result = player.result, None
            if result is None or result.get("failed"):
                raise BlockingIOError
            return {"player": player.snapshot(), "result": result}


def create_app(upstream, access_path):
    relay = Relay()
    watchers = threading.BoundedSemaphore(12)

    def app(env, start_response):
        def reply(status, result=None):
            data = {"status": "failed"} if result is None else {"status": "ok", "remote": result}
            payload = json.dumps({"subsonic-response": data}, separators=(",", ":")).encode()
            start_response(status, [("Content-Type", "application/json"),
                                    ("Cache-Control", "private, no-store"),
                                    ("Content-Length", str(len(payload)))])
            return [payload]

        if env["PATH_INFO"] != PATH or env["REQUEST_METHOD"] != "POST" or env.get("QUERY_STRING"):
            return reply("404 Not Found")
        if env.get("CONTENT_TYPE", "").split(";")[0] != "application/x-www-form-urlencoded":
            return reply("415 Unsupported Media Type")
        try:
            n = int(env.get("CONTENT_LENGTH") or "0")
            if not 0 < n <= 4 * 1024 * 1024:
                return reply("413 Payload Too Large")
            fields = parse_qs(env["wsgi.input"].read(n).decode(), keep_blank_values=True,
                              strict_parsing=True, errors="strict", max_num_fields=16)
            if any(len(values) != 1 for values in fields.values()):
                raise ValueError
            form = {k: v[0] for k, v in fields.items()}
            if not form["u"] or not all(re.fullmatch("[a-fA-F0-9]{32}", form[k]) for k in ("s", "t")):
                raise ValueError
        except (KeyError, ValueError, RecursionError):
            return reply("400 Bad Request")
        try:
            user = authenticate(upstream, form)
            check_access(access_path, user)
        except PermissionError:
            return reply("403 Forbidden")
        except (OSError, http.client.HTTPException, KeyError, TypeError, ValueError):
            return reply("503 Service Unavailable")
        slots = {"poll": relay.slots, "watch": watchers}.get(form.get("op"))
        if slots and not slots.acquire(False):
            return reply("429 Too Many Requests")
        try:
            return reply("200 OK", relay.exchange(user, form))
        except (KeyError, ValueError, RecursionError):
            return reply("400 Bad Request")
        except BlockingIOError:
            return reply("409 Conflict")
        finally:
            if slots:
                slots.release()
    return app


def from_env():
    return create_app(os.environ["NAVIDROME_URL"], Path("/access/access.json"))
