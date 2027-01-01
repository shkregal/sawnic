"""Optional Sawnic chart endpoint for Navidrome 0.66.0. Python 3.10+."""

import http.client
import json
import os
import re
import sqlite3
import threading
import time
from contextlib import closing
from hmac import compare_digest
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit
from wsgiref.simple_server import make_server

PATH = "/rest/getSawnicCharts.view"
MAX_BODY = 256 * 1024
MAX_IDS = 250


def accessible_libraries(upstream, form):
    # The upstream is fixed by the operator. Never follow redirects or pass
    # caller-selected folder IDs, credentials in URLs or arbitrary headers.
    target = urlsplit(upstream)
    if target.scheme not in ("http", "https") or not target.hostname:
        raise ValueError("Invalid Navidrome origin")
    klass = http.client.HTTPSConnection if target.scheme == "https" else http.client.HTTPConnection
    path = target.path.rstrip("/") + "/rest/getMusicFolders.view"
    auth = {key: form[key][0] for key in ("u", "s", "t")}
    body = urlencode(dict(auth, c="Sawnic", v="1.16.1", f="json"))
    with closing(klass(target.hostname, target.port, timeout=3)) as upstream_conn:
        upstream_conn.request("POST", path, body, {"Content-Type": "application/x-www-form-urlencoded"})
        res = upstream_conn.getresponse()
        if res.status in (401, 403):
            raise PermissionError
        if res.status != 200:
            raise OSError("Navidrome unavailable")
        result = json.loads(res.read(1024 * 1024))["subsonic-response"]
    if result.get("status") != "ok":
        raise PermissionError
    return {int(row["id"]) for row in result["musicFolders"].get("musicFolder", [])}


class Counts:
    def __init__(self, path, ttl=600):
        self.uri = Path(path).resolve().as_uri() + "?mode=ro"
        self.ttl = ttl
        self.expires = 0
        self.lock = threading.Lock()
        self.by_id = {}

    def read(self):
        with self.lock:
            if time.monotonic() >= self.expires:
                with closing(sqlite3.connect(self.uri, uri=True, timeout=1)) as db:
                    db.execute("PRAGMA query_only=ON")
                    rows = db.execute("""
                        SELECT f.id, f.library_id, SUM(a.play_count) AS plays
                        FROM annotation a
                        JOIN media_file f ON f.id = a.item_id
                        WHERE a.item_type = 'media_file' AND a.play_count > 0
                          AND f.missing = 0
                        GROUP BY f.id, f.library_id
                        ORDER BY plays DESC, f.id
                    """)
                    self.by_id = {key: (library, count) for key, library, count in rows}
                self.expires = time.monotonic() + self.ttl
            return self.by_id

    def songs(self, allowed, ids):
        if not allowed:
            return []
        rows = self.read()
        result = []
        for key in dict.fromkeys(ids) if ids else rows:
            if key in rows and rows[key][0] in allowed:
                result.append([key, rows[key][1]])
                if not ids and len(result) == 50:
                    break
        return result


def create_app(database, upstream, *, api_key):
    if not re.fullmatch("[0-9a-f]{64}", api_key):
        raise ValueError("The chart API key must be 64 lowercase hex characters")
    expected_key = api_key.encode("ascii")
    counts = Counts(database)

    def app(env, start_response):
        def reply(status, songs=None):
            data = {"status": "failed"} if songs is None else {
                "status": "ok", "charts": {"songs": songs}
            }
            payload = json.dumps({"subsonic-response": data}, separators=(",", ":")).encode()
            start_response(status, [
                ("Content-Type", "application/json"), ("Cache-Control", "private, no-store"),
                ("Content-Length", str(len(payload))),
            ])
            return [payload]

        if env["PATH_INFO"] != PATH or env["REQUEST_METHOD"] != "POST" or env.get("QUERY_STRING"):
            return reply("404 Not Found")
        supplied_key = env.get("HTTP_X_SAWNIC_API_KEY", "").encode("utf-8")
        if not compare_digest(supplied_key, expected_key):
            return reply("401 Unauthorized")
        if env.get("CONTENT_TYPE", "").split(";")[0] != "application/x-www-form-urlencoded":
            return reply("415 Unsupported Media Type")
        try:
            length = int(env.get("CONTENT_LENGTH") or "0")
            if length <= 0 or length > MAX_BODY:
                return reply("413 Payload Too Large")
            form = parse_qs(env["wsgi.input"].read(length).decode(), keep_blank_values=True,
                            max_num_fields=MAX_IDS + 6, strict_parsing=True)
        except ValueError:
            return reply("400 Bad Request")
        if any(len(form.get(key, [])) != 1 for key in ("u", "s", "t")):
            return reply("401 Unauthorized")
        if not form["u"][0] or not all(re.fullmatch("[a-fA-F0-9]{32}", form[k][0]) for k in ("s", "t")):
            return reply("401 Unauthorized")
        ids = form.get("id", [])
        if len(ids) > MAX_IDS or any(not key or len(key) > 512 for key in ids):
            return reply("400 Bad Request")
        try:
            allowed = accessible_libraries(upstream, form)
            return reply("200 OK", counts.songs(allowed, ids))
        except PermissionError:
            return reply("403 Forbidden")
        except (OSError, sqlite3.Error, http.client.HTTPException, KeyError, ValueError, TypeError):
            return reply("503 Service Unavailable")

    return app


def from_env():
    key_path = Path(os.environ["SAWNIC_CHARTS_API_KEY_FILE"])
    api_key = key_path.read_text(encoding="ascii").strip()
    return create_app(os.environ["NAVIDROME_DB"], os.environ["NAVIDROME_URL"], api_key=api_key)


if __name__ == "__main__":
    with make_server("127.0.0.1", 8547, from_env()) as server:
        server.serve_forever()
