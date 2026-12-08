"""Browser front end for the attack/defence scenarios.

  python -m securechat.web            # then open http://127.0.0.1:8000

Serves the built dashboard in web/ (source in frontend/, `npm run build`) and runs scenarios live on request:
  GET  /api/scenarios      list of the 8 scenarios
  POST /api/run/<n>        run scenario n now, return outcome + log + wire dump
"""

from __future__ import annotations

import argparse
import json
import tempfile
from dataclasses import asdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from .scenarios import ALICE_MESSAGES, SCENARIOS, run_scenario

WEB = (Path(__file__).resolve().parent.parent / "web").resolve()
# Set explicitly: Windows' registry can map .js to text/plain, which browsers refuse for modules.
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
         ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json"}
BY_NUMBER = {sc.number: sc for sc in SCENARIOS}


def scenario_list() -> list[dict]:
    return [{"number": s.number, "title": s.title, "mode": s.mode, "attack": s.attack,
             "goal": s.goal, "expected": s.expected} for s in SCENARIOS]


def run(number: int) -> dict:
    sc = BY_NUMBER[number]
    with tempfile.TemporaryDirectory() as tmp:
        passed, outcome = run_scenario(sc, Path(tmp), echo=False)
        stem = f"scenario{sc.number}_{sc.mode}_{sc.attack}"
        log = (Path(tmp) / f"{stem}.log").read_text()
        wire_path = Path(tmp) / f"{stem}_wire.txt"
        wire = wire_path.read_text() if wire_path.exists() else ""
    return {"number": number, "passed": passed, "outcome": asdict(outcome),
            "sent": ALICE_MESSAGES, "log": log.splitlines(), "wire": wire}


class Handler(BaseHTTPRequestHandler):
    def _send(self, code: int, body: bytes, ctype: str) -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _json(self, obj, code: int = 200) -> None:
        self._send(code, json.dumps(obj).encode(), "application/json")

    def do_GET(self) -> None:
        if self.path == "/api/scenarios":
            return self._json(scenario_list())
        path = self.path.split("?", 1)[0]
        f = (WEB / (path.lstrip("/") or "index.html")).resolve()
        if f.is_file() and f.is_relative_to(WEB):  # resolve() + check blocks ../ traversal
            self._send(200, f.read_bytes(), TYPES.get(f.suffix, "application/octet-stream"))
        else:
            self._json({"error": "not found"}, 404)

    def do_POST(self) -> None:
        prefix = "/api/run/"
        if not self.path.startswith(prefix):
            return self._json({"error": "not found"}, 404)
        try:
            number = int(self.path[len(prefix):])
        except ValueError:
            return self._json({"error": "bad scenario number"}, 400)
        if number not in BY_NUMBER:
            return self._json({"error": "unknown scenario"}, 404)
        self._json(run(number))

    def log_message(self, *args) -> None:  # keep the console quiet
        pass


def main() -> None:
    p = argparse.ArgumentParser(description="SecureChat web dashboard")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8000)
    args = p.parse_args()
    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"SecureChat dashboard on http://{args.host}:{args.port}  (Ctrl+C to stop)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
