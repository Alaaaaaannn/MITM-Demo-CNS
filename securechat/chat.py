"""Interactive SecureChat client (for the live demonstration).

Bob (listens):
  python -m securechat.chat listen  --port 9000 --name bob   --mode authdh --key keys/bob.key   --peer keys/alice.pub
Alice (connects):
  python -m securechat.chat connect --host 127.0.0.1 --port 9000 --name alice --mode authdh --key keys/alice.key --peer keys/bob.pub

Point Alice at Mallory's port (e.g. 9001) instead of 9000 to run an attack.
Type messages and press Enter; /quit to leave.
"""

from __future__ import annotations

import argparse
import socket
import sys
import threading
from datetime import datetime
from pathlib import Path

from .crypto_core import Identity, fingerprint, load_public_key
from .session import MODES, ProtocolError, Session, SecurityError


def _ts() -> str:
    return datetime.now().strftime("%H:%M:%S")


def main() -> None:
    p = argparse.ArgumentParser(description="SecureChat interactive client")
    p.add_argument("role", choices=("listen", "connect"))
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=9000)
    p.add_argument("--name", required=True)
    p.add_argument("--mode", choices=MODES, default="authdh")
    p.add_argument("--key", type=Path, help="our private identity key (authdh)")
    p.add_argument("--peer", type=Path, help="peer's pinned public key (authdh)")
    args = p.parse_args()

    for path in (args.key, args.peer):
        if path and not path.exists():
            sys.exit(f"Key file '{path}' not found. Create the keys first:\n"
                     f"  .venv/bin/python -m securechat.keygen alice\n"
                     f"  .venv/bin/python -m securechat.keygen bob")
    identity = Identity.load(args.key) if args.key else None
    peer_public = load_public_key(args.peer) if args.peer else None
    if identity:
        print(f"[{_ts()}] our identity fingerprint : {identity.fingerprint}")
    if peer_public:
        print(f"[{_ts()}] pinned peer fingerprint  : {fingerprint(peer_public)}")

    if args.role == "listen":
        srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        srv.bind(("0.0.0.0", args.port))
        srv.listen(1)
        print(f"[{_ts()}] listening on port {args.port} (mode={args.mode}) ...")
        sock, addr = srv.accept()
        srv.close()
        print(f"[{_ts()}] connection from {addr[0]}:{addr[1]}")
    else:
        sock = socket.create_connection((args.host, args.port))
        print(f"[{_ts()}] connected to {args.host}:{args.port}")

    sess = Session(sock, name=args.name, mode=args.mode, identity=identity, peer_public=peer_public,
                   log=lambda m: print(f"[{_ts()}] {m}", flush=True))
    try:
        sess.respond() if args.role == "listen" else sess.initiate()
    except SecurityError as exc:
        print(f"[{_ts()}] !!! SECURITY ALERT: {exc}")
        sock.close()
        sys.exit(2)
    except ProtocolError as exc:
        print(f"[{_ts()}] handshake failed: {exc}")
        sock.close()
        sys.exit(2)
    if sess.session_fingerprint:
        print(f"[{_ts()}] compare this session fingerprint with your peer: {sess.session_fingerprint}")
    print(f"[{_ts()}] chatting with {sess.peer_name}. Type /quit to exit.\n")

    def reader():
        try:
            while True:
                msg = sess.recv()
                if msg is None:
                    print(f"\n[{_ts()}] {sess.peer_name} left the chat.")
                    break
                print(f"[{_ts()}] {sess.peer_name}: {msg}", flush=True)
        except SecurityError as exc:
            print(f"\n[{_ts()}] !!! SECURITY ALERT: {exc}", flush=True)
        except ProtocolError as exc:
            print(f"\n[{_ts()}] protocol error: {exc}", flush=True)
        finally:
            import os
            os._exit(0)

    threading.Thread(target=reader, daemon=True).start()
    try:
        for line in sys.stdin:
            line = line.rstrip("\n")
            if line == "/quit":
                break
            if line:
                sess.send(line)
    except (KeyboardInterrupt, OSError):
        pass
    sess.close()


if __name__ == "__main__":
    main()
