"""Automated attack / defence scenarios.

Each scenario starts three real actors on localhost TCP sockets:
  Bob (server)  <---->  Mallory (attacker proxy)  <---->  Alice (client)
runs a scripted conversation, records everything to a log and a wire hexdump,
and checks the observed outcome against the expected one.

  python -m securechat.scenarios                 # all scenarios -> evidence/scenarios/
  python -m securechat.scenarios --only 3 4
"""

from __future__ import annotations

import argparse
import json
import platform
import socket
import threading
import time
from dataclasses import asdict, dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Callable

from .attacker import Mallory
from .crypto_core import Identity
from .session import ProtocolError, SecurityError, Session

ALICE_MESSAGES = [
    "Hi Bob, it's Alice. Ready for the transfer details?",
    "Please transfer Rs 5000 to account 1234-5678.",
    "Thanks, talk later.",
]


@dataclass
class Scenario:
    number: int
    title: str
    mode: str
    attack: str
    goal: str
    expected: str
    check: Callable[["Outcome"], bool] = field(repr=False)


@dataclass
class Outcome:
    bob_received: list = field(default_factory=list)
    alice_received: list = field(default_factory=list)
    alice_alert: str = ""
    bob_alert: str = ""
    mallory_read: list = field(default_factory=list)
    mallory_modified: int = 0
    alice_fp: str = ""
    bob_fp: str = ""
    handshake_ms: float = 0.0


def _secret_leaked(o: Outcome) -> bool:
    return any("1234-5678" in m for m in o.mallory_read)


SCENARIOS = [
    Scenario(1, "No encryption, passive eavesdropper", "plain", "passive",
             "Show why encryption is needed",
             "Mallory reads every message (confidentiality broken)",
             lambda o: _secret_leaked(o) and len(o.bob_received) == 3),
    Scenario(2, "Unauthenticated DH + AES-GCM, passive eavesdropper", "dh", "passive",
             "Show that encryption stops eavesdropping",
             "Mallory sees only ciphertext; Bob gets all 3 messages",
             lambda o: not o.mallory_read and o.bob_received == ALICE_MESSAGES),
    Scenario(3, "Unauthenticated DH, active key-swap MITM", "dh", "keyswap",
             "Show the classic Diffie-Hellman man-in-the-middle",
             "Mallory decrypts everything and changes the account number; nobody notices",
             lambda o: _secret_leaked(o) and o.mallory_modified >= 1
             and any("9999-0000" in m for m in o.bob_received)
             and not o.alice_alert and not o.bob_alert),
    Scenario(4, "Authenticated DH (Ed25519), active key-swap MITM", "authdh", "keyswap",
             "Show that signed handshakes defeat the MITM",
             "Alice detects the bad signature and aborts; nothing is sent",
             lambda o: "signature" in o.alice_alert and not o.mallory_read and not o.bob_received),
    Scenario(5, "Authenticated DH, ciphertext tampering", "authdh", "tamper",
             "Show AES-GCM integrity protection",
             "Bob detects the tag mismatch and drops the message",
             lambda o: "TAMPERED" in o.bob_alert and o.bob_received == []),
    Scenario(6, "Authenticated DH, replay attack", "authdh", "replay",
             "Show sequence-number replay protection",
             "Bob accepts message 1 once and rejects the replayed copy",
             lambda o: "REPLAYED" in o.bob_alert and o.bob_received == ALICE_MESSAGES[:1]),
    Scenario(7, "Authenticated DH, downgrade to plaintext", "authdh", "downgrade",
             "Show downgrade protection",
             "Bob refuses the downgraded HELLO; no message is exposed",
             lambda o: "downgrade" in o.bob_alert and not o.mallory_read),
    Scenario(8, "Authenticated DH, passive eavesdropper (normal use)", "authdh", "passive",
             "Baseline: the full protocol working normally",
             "All messages delivered; Mallory reads nothing; session fingerprints match",
             lambda o: o.bob_received == ALICE_MESSAGES and not o.mallory_read
             and o.alice_fp and o.alice_fp == o.bob_fp),
]


class ScenarioLog:
    def __init__(self, path: Path, echo: bool = True):
        self.path = path
        self.echo = echo
        self._lock = threading.Lock()
        self._t0 = time.perf_counter()
        path.write_text("")

    def __call__(self, actor: str, msg: str) -> None:
        line = f"{datetime.now().strftime('%H:%M:%S.%f')[:-3]} +{(time.perf_counter() - self._t0) * 1000:7.1f}ms [{actor:<7}] {msg}"
        with self._lock:
            with self.path.open("a") as fh:
                fh.write(line + "\n")
            if self.echo:
                print(line, flush=True)

    def actor(self, name: str) -> Callable[[str], None]:
        return lambda m: self(name, m)


def _listener() -> socket.socket:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.bind(("127.0.0.1", 0))
    s.listen(1)
    s.settimeout(15)
    return s


def run_scenario(sc: Scenario, out_dir: Path, echo: bool = True) -> tuple[bool, Outcome]:
    out_dir.mkdir(parents=True, exist_ok=True)
    stem = f"scenario{sc.number}_{sc.mode}_{sc.attack}"
    log = ScenarioLog(out_dir / f"{stem}.log", echo=echo)
    outcome = Outcome()

    alice_id, bob_id = Identity.generate(), Identity.generate()
    log("SETUP", f"Scenario {sc.number}: {sc.title}")
    log("SETUP", f"goal: {sc.goal}")
    log("SETUP", f"protocol mode={sc.mode}, attack={sc.attack}")
    if sc.mode == "authdh":
        log("SETUP", f"Alice identity {alice_id.fingerprint} (pinned by Bob)")
        log("SETUP", f"Bob   identity {bob_id.fingerprint} (pinned by Alice)")

    bob_srv, mal_srv = _listener(), _listener()
    bob_port, mal_port = bob_srv.getsockname()[1], mal_srv.getsockname()[1]
    log("SETUP", f"Bob listens on 127.0.0.1:{bob_port}; Mallory intercepts on 127.0.0.1:{mal_port}")

    mallory = Mallory(mal_srv, ("127.0.0.1", bob_port), sc.attack, log=log.actor("MALLORY"),
                      wire_dump=out_dir / f"{stem}_wire.txt")

    def bob() -> None:
        blog = log.actor("BOB")
        sock, _ = bob_srv.accept()
        sock.settimeout(15)
        sess = Session(sock, name="bob", mode=sc.mode, identity=bob_id, peer_public=alice_id.public_bytes, log=blog)
        try:
            sess.respond()
            outcome.bob_fp = sess.session_fingerprint or ""
            while (msg := sess.recv()) is not None:
                blog(f"received: {msg!r}")
                outcome.bob_received.append(msg)
                sess.send(f"OK, got message {len(outcome.bob_received)}.")
            blog("peer left the chat")
        except SecurityError as exc:
            outcome.bob_alert = str(exc)
            blog(f"!!! SECURITY ALERT: {exc}")
        except (ProtocolError, OSError) as exc:
            blog(f"connection ended: {exc}")
        finally:
            sess.close()

    t_bob = threading.Thread(target=bob, daemon=True)
    t_mal = threading.Thread(target=mallory.run, daemon=True)
    t_bob.start(); t_mal.start()

    alog = log.actor("ALICE")
    sock = socket.create_connection(("127.0.0.1", mal_port), timeout=15)
    sess = Session(sock, name="alice", mode=sc.mode, identity=alice_id, peer_public=bob_id.public_bytes, log=alog)
    try:
        t0 = time.perf_counter()
        sess.initiate()
        outcome.handshake_ms = (time.perf_counter() - t0) * 1000
        outcome.alice_fp = sess.session_fingerprint or ""
        for text in ALICE_MESSAGES:
            alog(f"sending: {text!r}")
            sess.send(text)
            reply = sess.recv()
            if reply is None:
                alog("connection closed by peer")
                break
            alog(f"received: {reply!r}")
            outcome.alice_received.append(reply)
    except SecurityError as exc:
        outcome.alice_alert = str(exc)
        alog(f"!!! SECURITY ALERT: {exc}")
    except (ProtocolError, OSError) as exc:
        alog(f"connection ended: {exc}")
    finally:
        sess.close()

    t_bob.join(10); t_mal.join(10)
    bob_srv.close(); mal_srv.close()
    outcome.mallory_read = mallory.plaintexts_read
    outcome.mallory_modified = mallory.messages_modified

    if outcome.alice_fp or outcome.bob_fp:
        same = outcome.alice_fp == outcome.bob_fp
        log("RESULT", f"session fingerprints: Alice {outcome.alice_fp or '-'} | Bob {outcome.bob_fp or '-'} "
                      f"-> {'MATCH' if same else 'DIFFERENT (a MITM would be visible on comparison)'}")
    log("RESULT", f"Bob received {len(outcome.bob_received)} message(s): {outcome.bob_received}")
    log("RESULT", f"Mallory read {len(outcome.mallory_read)} plaintext message(s), modified {outcome.mallory_modified}")
    if outcome.alice_alert or outcome.bob_alert:
        log("RESULT", f"alerts: Alice={outcome.alice_alert or '-'} | Bob={outcome.bob_alert or '-'}")
    passed = bool(sc.check(outcome))
    log("RESULT", f"expected: {sc.expected}")
    log("RESULT", f"verdict : {'PASS - behaved as expected' if passed else 'FAIL - unexpected behaviour'}")
    return passed, outcome


def main() -> None:
    p = argparse.ArgumentParser(description="Run SecureChat attack/defence scenarios")
    p.add_argument("--out", type=Path, default=Path("evidence/scenarios"))
    p.add_argument("--only", type=int, nargs="*")
    p.add_argument("--quiet", action="store_true")
    args = p.parse_args()

    selected = [s for s in SCENARIOS if not args.only or s.number in args.only]
    results = []
    for sc in selected:
        print(f"\n{'=' * 100}\nSCENARIO {sc.number}: {sc.title}\n{'=' * 100}", flush=True)
        passed, outcome = run_scenario(sc, args.out, echo=not args.quiet)
        results.append({"scenario": sc.number, "title": sc.title, "mode": sc.mode, "attack": sc.attack,
                        "expected": sc.expected, "passed": passed, **asdict(outcome)})

    rows = ["| # | Scenario | Mode | Attack | Mallory read | Modified | Alert raised | Expected behaviour | Verdict |",
            "|---|---|---|---|---|---|---|---|---|"]
    for r in results:
        alert = " + ".join(n for n, a in (("Bob", r["bob_alert"]), ("Alice", r["alice_alert"])) if a) or "none"
        rows.append(f"| {r['scenario']} | {r['title']} | {r['mode']} | {r['attack']} | {len(r['mallory_read'])} | "
                    f"{r['mallory_modified']} | {alert} | {r['expected']} | {'PASS' if r['passed'] else 'FAIL'} |")
    summary = (f"# SecureChat scenario results\n\nRun at {datetime.now().isoformat(timespec='seconds')} on "
               f"{platform.node()} ({platform.system()} {platform.release()}, Python {platform.python_version()})\n\n"
               + "\n".join(rows) + "\n")
    (args.out / "summary.md").write_text(summary)
    (args.out / "summary.json").write_text(json.dumps(results, indent=2))
    print("\n" + summary)
    failed = [r for r in results if not r["passed"]]
    print(f"{len(results) - len(failed)}/{len(results)} scenarios behaved as expected.")
    raise SystemExit(1 if failed else 0)


if __name__ == "__main__":
    main()
