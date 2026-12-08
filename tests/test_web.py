import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

from securechat.web import Handler


def test_static_serving_and_traversal_blocked():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"
    try:
        r = urllib.request.urlopen(base + "/")
        assert r.headers["Content-Type"].startswith("text/html")
        for bad in ("/../securechat/web.py", "/%2e%2e/README.md", "/nope.js"):
            try:
                urllib.request.urlopen(base + bad)
                raise AssertionError(f"{bad} should 404")
            except urllib.error.HTTPError as e:
                assert e.code == 404
    finally:
        srv.shutdown()
