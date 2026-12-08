# SecureChat — End-to-End Encrypted Messaging and a Man-in-the-Middle Lab

Cryptography and Network Security (CNS) course project, 20-mark component.
Language: **Python 3** (`cryptography` library, OpenSSL backend).

SecureChat is a two-party chat protocol built from X25519 Diffie–Hellman, HKDF-SHA256,
AES-256-GCM and Ed25519 signatures. It runs alongside **Mallory**, an attacker proxy, so the
project can show each attack *succeeding* against a weaker protocol mode and *failing*
against the full one.

| Mode | What it adds | Weak against |
|---|---|---|
| `plain` | nothing (baseline) | eavesdropping, everything |
| `dh` | ephemeral X25519 + HKDF + AES-256-GCM | active man-in-the-middle (key swap) |
| `authdh` | + Ed25519-signed handshake transcript, pinned keys, replay counters, downgrade check | — (all 5 lab attacks detected) |

## Quick start

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
./run_all.sh            # tests + 8 attack scenarios + benchmarks + figures -> evidence/
```

## Web dashboard

```bash
python -m securechat.web        # open http://127.0.0.1:8000
```

Pick any of the 8 scenarios and press **Run live**: Alice, Mallory and Bob run on real localhost
sockets and the page shows what each one sent, read and received, a three-lane timeline of the
log, and the raw wire capture. Standard library only (`http.server`); no extra dependencies.

## Live demo (three terminals)

```bash
# once: create identities
.venv/bin/python -m securechat.keygen alice
.venv/bin/python -m securechat.keygen bob

# T1 - Bob
.venv/bin/python -m securechat.chat listen --port 9000 --name bob --mode dh
# T2 - Mallory (attacker) between Alice and Bob
.venv/bin/python -m securechat.attacker --listen 9001 --target 127.0.0.1:9000 --attack keyswap
# T3 - Alice (connects to Mallory's port, thinking it is Bob)
.venv/bin/python -m securechat.chat connect --port 9001 --name alice --mode dh
```

Type `Please transfer Rs 5000 to account 1234-5678.` as Alice: Mallory prints the plaintext and Bob
receives `9999-0000`. Now restart all three with `--mode authdh` and the keys:

```bash
.venv/bin/python -m securechat.chat listen  --port 9000 --name bob   --mode authdh --key keys/bob.key   --peer keys/alice.pub
.venv/bin/python -m securechat.attacker --listen 9001 --target 127.0.0.1:9000 --attack keyswap
.venv/bin/python -m securechat.chat connect --port 9001 --name alice --mode authdh --key keys/alice.key --peer keys/bob.pub
```

Alice prints `SECURITY ALERT: responder's Ed25519 signature does not verify ... possible MAN-IN-THE-MIDDLE`.
Other attacks: `--attack passive | tamper | replay | downgrade`.
To run across two laptops, use Bob's LAN IP in `--target` / `--host`.

**Wireshark evidence:** capture on the loopback interface (`lo`) with display filter
`tcp.port == 9000 || tcp.port == 9001`, then *Follow → TCP Stream*. In `plain` mode the messages are
readable; in `dh`/`authdh` only base64 ciphertext is visible. Or capture from a terminal:
`sudo tcpdump -i lo -w evidence/capture.pcap 'tcp port 9000 or tcp port 9001'`.

## Layout

```
securechat/
  crypto_core.py   primitives: Ed25519, X25519, HKDF, AES-256-GCM, transcript hash
  wire.py          length-prefixed JSON framing, hexdump
  session.py       handshake + message layer (plain / dh / authdh)
  attacker.py      Mallory: passive, keyswap, tamper, replay, downgrade
  chat.py          interactive client     keygen.py   identity keys
  scenarios.py     8 automated attack/defence scenarios with verdicts
tests/             30 pytest tests (unit, protocol, end-to-end attacks)
benchmarks/        B1–B6 performance and avalanche analysis -> graphs
tools/             renders real logs into figures for the report
evidence/          generated: logs, wire hexdumps, graphs, junit.xml, SHA-256 manifest
docs/              project report and IEEE-style technical paper (.docx)
```

## Evidence produced by `run_all.sh`

* `evidence/system_info.txt`: machine, OS, Python, OpenSSL versions
* `evidence/tests/`: `pytest -v` output and JUnit XML
* `evidence/scenarios/`: per-scenario timestamped logs, raw wire hexdumps, `summary.md`
* `evidence/benchmarks/`: `results.md`, `results.json`, CSV and PNG graphs
* `evidence/figures/`: console-style figures rendered from the logs
* `evidence/run_console.log`: full transcript of the run
* `evidence/MANIFEST.sha256`: hashes of every evidence file (shows nothing was edited afterwards)

> Mallory is for lab use on your own machines only.

## Rebuilding the documents

`docs/CNS_Project_Report.docx` and `docs/CNS_Technical_Paper_IEEE.docx` (plus PDFs) are generated from the evidence,
so every number in them matches the latest run:

```bash
./run_all.sh
cd docs/build && npm install docx@9 && ./build.sh   # needs Node.js and LibreOffice
```
