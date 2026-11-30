"""Shared fixture for API integration tests: an isolated data directory plus a live local server."""
from __future__ import annotations

import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import server  # noqa: E402
import store  # noqa: E402

_TABLES_CHILD_FIRST = ('item_analyses', 'score_edits', 'teachers', 'notes', 'key_students', 'exams', 'settings')


class _QuietHandler(server.Handler):
    def log_message(self, *args):
        pass


class LiveServer:
    """Points `store.DATA` at a fresh temp directory and serves the app on an ephemeral port."""

    def __init__(self):
        self._tmp = tempfile.TemporaryDirectory(prefix='zhixu-test-')
        self._previous_data = store.DATA
        store.DATA = Path(self._tmp.name)
        store.init_db()
        server.invalidate_cache()
        self.httpd = server.ThreadingHTTPServer(('127.0.0.1', 0), _QuietHandler)
        self.port = self.httpd.server_address[1]
        self.base = f'http://127.0.0.1:{self.port}'
        self._thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self._thread.start()

    def reset(self) -> None:
        with store.db() as conn:
            for table in _TABLES_CHILD_FIRST:
                conn.execute(f'DELETE FROM {table}')  # test-only cleanup
        server.invalidate_cache()

    def stop(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
        self._thread.join()
        store.DATA = self._previous_data
        server.invalidate_cache()
        self._tmp.cleanup()


class LiveServerTestCase(unittest.TestCase):
    """Each test gets an empty database behind a running server.

    `share_server = True` keeps one server per class and wipes all tables before each test,
    for suites with many small tests.
    """

    share_server = False

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls._shared = LiveServer() if cls.share_server else None

    @classmethod
    def tearDownClass(cls):
        if cls._shared is not None:
            cls._shared.stop()
        super().tearDownClass()

    def setUp(self):
        super().setUp()
        if self._shared is not None:
            self.live = self._shared
            self.live.reset()
        else:
            self.live = LiveServer()
            self.addCleanup(self.live.stop)
        self.port, self.base = self.live.port, self.live.base

    def request(self, path: str, body: dict | None = None, headers: dict | None = None):
        """(status, body bytes, headers); raises HTTPError for 4xx/5xx."""
        all_headers = {'Origin': self.base, **(headers or {})}
        data = None
        if body is not None:
            data = json.dumps(body, ensure_ascii=False).encode('utf-8')
            all_headers['Content-Type'] = 'application/json'
        with urlopen(Request(self.base + path, data=data, headers=all_headers), timeout=20) as resp:
            return resp.status, resp.read(), resp.headers

    def get_raw(self, path: str) -> tuple[bytes, dict]:
        _, body, headers = self.request(path)
        return body, dict(headers)

    def call(self, path: str, body: dict | None = None):
        """JSON response of a GET (no body) or POST (with body)."""
        return json.loads(self.request(path, body)[1])

    def post_error(self, path: str, payload: dict) -> tuple[int, str]:
        """POST expected to fail; returns (status, error message)."""
        try:
            self.request(path, payload)
        except HTTPError as err:
            return err.code, json.loads(err.read()).get('error', '')
        self.fail(f'Expected an HTTP error from {path}')
