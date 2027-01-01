import io
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlencode

from charts import Counts, PATH, create_app

API_KEY = "3" * 64


class Charts(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "db.sqlite"
        self.db = sqlite3.connect(self.path)
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE media_file(id TEXT PRIMARY KEY, library_id INTEGER, missing INTEGER);
            CREATE TABLE annotation(item_type TEXT, user_id TEXT, item_id TEXT, play_count INTEGER);
            INSERT INTO media_file VALUES ('a',1,0),('b',1,0),('hidden',2,0),('gone',1,1);
            INSERT INTO annotation VALUES
                ('media_file','user1','a',5),('media_file','user2','a',4),
                ('media_file','user2','b',7),('media_file','user1','hidden',999),
                ('media_file','user1','gone',99),('album','user2','a',23);
        """)
        self.app = create_app(self.path, "http://localhost:4533", api_key=API_KEY)

    def request(self, *, api_key=API_KEY, **args):
        body = urlencode(dict(u="test", s="1"*32, t="2"*32, **args), doseq=True).encode()
        env = dict(PATH_INFO=PATH, REQUEST_METHOD="POST", CONTENT_LENGTH=str(len(body)),
                   CONTENT_TYPE="application/x-www-form-urlencoded", **{"wsgi.input": io.BytesIO(body)})
        if api_key is not None:
            env["HTTP_X_SAWNIC_API_KEY"] = api_key
        status = []
        response = self.app(env, lambda s, h: status.append(s))
        return status[0], json.loads(response[0])["subsonic-response"]

    @patch("charts.accessible_libraries")
    def test_api_key_required_before_contacting_upstream(self, auth):
        for key in (None, "", "4" * 64, "é" * 64):
            with self.subTest(key=key):
                self.assertEqual(self.request(api_key=key)[0], "401 Unauthorized")
        auth.assert_not_called()
        with self.assertRaises(ValueError):
            create_app(self.path, "http://localhost", api_key="")

    @patch("charts.accessible_libraries")
    def test_scope_and_totals(self, auth):
        auth.return_value = {1}
        self.assertEqual(self.request()[1]["charts"]["songs"], [["a",9],["b",7]])
        self.assertEqual(self.request(id=["a","a","hidden"])[1]["charts"]["songs"], [["a",9]])
        auth.return_value = {2}
        self.assertEqual(self.request()[1]["charts"]["songs"], [["hidden",999]])
        auth.return_value = set()
        self.assertEqual(self.request()[1]["charts"]["songs"], [])
        auth.side_effect = PermissionError()
        self.assertEqual(self.request()[0], "403 Forbidden")

    def test_cap_and_read_only(self):
        self.db.executemany("INSERT INTO media_file VALUES (?,1,0)", [(str(i),) for i in range(60)])
        self.db.execute("INSERT INTO annotation SELECT 'media_file','user1',id,1 FROM media_file")
        self.db.commit()
        counts = Counts(self.path)
        rows = counts.songs({1}, [])
        self.assertEqual(len(rows), 50)
        self.assertEqual(rows[0], ["a",10])
        self.assertEqual(len(counts.songs({1}, [str(i) for i in range(60)])), 60)
        self.assertEqual(self.request(id=["a"]*251)[0], "400 Bad Request")
        self.assertEqual(self.request(id=[""])[0], "400 Bad Request")
        self.assertFalse(Counts(self.path.parent / "missing.db").songs(set(), []))

    @patch("charts.accessible_libraries", return_value={1})
    def test_missing_database_does_not_create_new_file(self, auth):
        missing = self.path.parent / "missing.db"
        self.app = create_app(missing, "http://localhost", api_key=API_KEY)
        self.assertEqual(self.request()[0], "503 Service Unavailable")
        self.assertFalse(missing.exists())

class Authentication(unittest.TestCase):
    @patch("charts.http.client.HTTPConnection")
    def test_limit_to_upstream_libraries_and_keep_tokens_out_of_urls(self, connection):
        from charts import accessible_libraries
        from urllib.parse import parse_qs

        upstream = connection.return_value
        reply = upstream.getresponse.return_value
        reply.status = 200
        reply.read.return_value = json.dumps({"subsonic-response": {
            "status":"ok", "musicFolders":{"musicFolder":[{"id":2},{"id":"9"}]}
        }}).encode()
        form = {"u":["example"], "t":["a"*32], "s":["b"*32], "musicFolderId":["1"], "id":["song"]}
        result = accessible_libraries("http://localhost:4533/base", form)
        self.assertEqual(result, {2,9})
        method, path, body, _ = upstream.request.call_args.args
        self.assertEqual((method, path), ("POST", "/base/rest/getMusicFolders.view"))
        self.assertEqual(set(parse_qs(body)), {"s","t","u","v","f","c"})
        reply.status = 302
        with self.assertRaises(OSError):
            accessible_libraries("http://localhost:4533", form)
