# SecureChat: Team Guide

**CNS 20-mark project: what it does, how to run it, how to present it**

---

## 1. What this project does (plain words)

**One line:** we built a small chat program, built a "hacker" program to attack it, and showed which protections stop which attacks.

### The story

Two people, **Alice** and **Bob**, want to chat privately over a network. A third person, **Mallory**, controls the network between them (think of a café Wi-Fi owner). Every message passes through her.

Alice wants to send: **"Please transfer Rs 5000 to account 1234-5678."**

The project asks what Mallory can do to that message, and what it takes to stop her.

### We tried three versions of the chat

**Version 1: no protection (`plain`)**
Messages travel as normal text, so Mallory reads them.
Lesson: you need encryption.

**Version 2: encrypted, but no identity check (`dh`)**
Alice and Bob agree on a secret key (Diffie–Hellman) and lock every message with it (AES).

- If Mallory only **watches**, she sees scrambled data she can't read. Good.
- But Mallory can do something cleverer. When Alice says "let's agree on a key", Mallory answers *pretending to be Bob*. When Bob answers, Mallory talks to Bob *pretending to be Alice*. Now there are two locked channels: Alice to Mallory, and Mallory to Bob. Mallory has the key to both.
- Mallory unlocks Alice's message, reads it, **changes the account to 9999-0000**, locks it again and sends it on. Bob pays Mallory, and **nobody gets any warning**.

This is the **man-in-the-middle (MITM) attack**, and it is the core of the project.
Lesson: encryption alone isn't enough. You must check *who* you agreed the key with.

**Version 3: encrypted and identity-checked (`authdh`)**
Before chatting, Alice and Bob swap **public keys** once, in person. These work like a digital ID card. During setup, each side **digitally signs** what it sends.

When Mallory tries the same trick, she can't fake Bob's signature. Alice checks it, sees it doesn't match Bob's ID, and shows **"SECURITY ALERT: possible man-in-the-middle"**. She stops before sending anything.

Version 3 also stops three other tricks:

| Mallory's trick | What stops it |
|---|---|
| **Tamper:** change bits of a locked message | Every message carries a checksum (AES-GCM tag). Bob notices it's broken and rejects the message. |
| **Replay:** resend an old message, so Bob pays twice | Messages are numbered 1, 2, 3… and Bob rejects a repeated number |
| **Downgrade:** trick both sides into using Version 1 | Both sides insist on Version 3 and refuse anything weaker |

### What is actually in the project

| Part | What it is |
|---|---|
| Chat program | Alice and Bob chat from terminal windows, in any of the 3 versions |
| Mallory (attacker program) | Sits between them and tries 5 attacks |
| 8 automatic scenarios | Run every attack and record the result. Versions 1 and 2 get broken; Version 3 stops everything. |
| Speed measurements | Full security costs about 1.5 milliseconds, which nobody would notice |
| Evidence folder | Logs, graphs and test results proving the code ran |
| Report and paper | Written explanation (`docs/`) |

### The main lesson

> **Locking your messages (encryption) is not enough. You must also verify who holds the other key (authentication). Otherwise an attacker in the middle can read and change everything, and you'll never know.**

This is why HTTPS uses certificates, WhatsApp/Signal have "safety numbers", and SSH asks "are you sure you trust this host?"

### Technical names, mapped to the simple ideas

| Simple idea | Technical name |
|---|---|
| Agree on a secret key over the network | Diffie–Hellman (X25519) |
| Lock messages | AES-256 encryption |
| Checksum that detects changes | GCM authentication tag |
| Digital signature or ID check | Ed25519 signatures |
| Turn the shared secret into usable keys | HKDF |
| Message numbering | Sequence numbers (replay protection) |
| Mallory in the middle | Man-in-the-middle (MITM) attack |

---

## 2. Setup (once per laptop)

Run everything from the project folder:

```bash
cd ~/Projects/CNS          # or wherever the project is
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # only on a new laptop
.venv/bin/python -m securechat.keygen alice
.venv/bin/python -m securechat.keygen bob
./run_all.sh               # should end with: 30 passed, 8/8 scenarios, "finished"
```

Open **three terminal windows** side by side and label them **BOB**, **MALLORY** and **ALICE**. Increase the font size.

---

## 3. Live demo (about 8 minutes)

**Always start the windows in this order: Bob, then Mallory, then Alice.**

### Part A: encryption without identity check gets broken (`dh`)

```bash
# BOB
.venv/bin/python -m securechat.chat listen --port 9000 --name bob --mode dh
# MALLORY
.venv/bin/python -m securechat.attacker --listen 9001 --target 127.0.0.1:9000 --attack keyswap
# ALICE (connects to Mallory's port, thinking it's Bob)
.venv/bin/python -m securechat.chat connect --port 9001 --name alice --mode dh
```

In Alice's window, type: `Please transfer Rs 5000 to account 1234-5678.`

What the audience sees:
- Mallory prints `DECRYPTED: …1234-5678` and `MODIFIED to: …9999-0000`.
- Bob receives **9999-0000**, and nobody is warned.
- The session fingerprints in Alice's and Bob's windows are **different**. That is the only trace.

**Say:** "Encrypted with AES-256, yet the attacker read and changed it, because Diffie–Hellman never checked who was on the other end."

`/quit` in Alice's window, then Ctrl+C in all windows.

### Part B: the full protocol stops it (`authdh`)

```bash
# BOB
.venv/bin/python -m securechat.chat listen --port 9000 --name bob --mode authdh --key keys/bob.key --peer keys/alice.pub
# MALLORY
.venv/bin/python -m securechat.attacker --listen 9001 --target 127.0.0.1:9000 --attack keyswap
# ALICE
.venv/bin/python -m securechat.chat connect --port 9001 --name alice --mode authdh --key keys/alice.key --peer keys/bob.pub
```

Alice shows `!!! SECURITY ALERT: … possible MAN-IN-THE-MIDDLE`. Mallory shows `ATTACK FAILED`.

**Say:** "Bob signs the handshake. Mallory can't fake his signature, and Alice already has Bob's public key, so she catches the swap before sending anything."

### Part C: other attacks (optional, about 1 minute each)

Repeat Part B, changing Mallory's `--attack`:

| `--attack` | Result |
|---|---|
| `tamper` | Bob: `authentication tag mismatch … TAMPERED` |
| `replay` | Bob: `REPLAYED message detected` |
| `downgrade` | Bob: `mode mismatch … possible downgrade` |
| `passive` | Normal chat works, Mallory sees only ciphertext, and the fingerprints **match** |

### Part D: evidence (1 minute)

Run `./run_all.sh` and explain: "This runs 30 tests, all 8 attack scenarios and the benchmarks, and saves logs, graphs and SHA-256 hashes to `evidence/`." Then open `evidence/scenarios/summary.md` to show the table with 8 PASS verdicts.

### Optional: Wireshark

`sudo wireshark`, capture on **Loopback: lo**, filter `tcp.port == 9001`, then right-click a packet → **Follow → TCP Stream**. In `plain` mode you see readable text; in `dh` mode you see random ciphertext.

---

## 4. Who presents what (12–15 minutes)

| Member | Topic | Time |
|---|---|---|
| 1 | Problem and background: Diffie–Hellman and the man-in-the-middle (`evidence/figures/diagram_mitm.png`) | 3 min |
| 2 | Protocol design: handshake (`evidence/figures/diagram_handshake.png`) and what each layer does | 3 min |
| 3 | **Live demo**, Parts A and B (C if time allows) | 5 min |
| 4 | Results: scenario table, graphs in `evidence/benchmarks/`, limitations, conclusion | 3 min |

---

## 5. Likely questions and short answers

- **Why not just encrypt?** Encryption hides messages from someone who only listens. It doesn't prove who you're talking to; Part A shows the attack.
- **What's forward secrecy?** A fresh key is made for every chat and then thrown away. A stolen long-term key can't decrypt old chats.
- **Why AES-GCM and not plain AES?** GCM adds a tamper-detection tag. Our test shows that flipping one plaintext bit flips exactly one ciphertext bit, so without the tag an attacker could make targeted edits.
- **How is replay stopped?** Messages are numbered, and Bob accepts only the next expected number.
- **How did Alice get Bob's public key safely?** It was exchanged beforehand in person and "pinned", like SSH's `known_hosts`. This is a stated limitation; real systems use certificates or safety numbers.
- **Did you write AES yourselves?** No. The primitives come from the `cryptography` library (OpenSSL). The protocol, key handling, numbering, all checks, and every attack are our own code.
- **How much slower is the secure version?** The handshake goes from about 0.3 ms to about 1.5 ms, which nobody would notice.

---

## 6. If something goes wrong

- **`Address already in use`:** Ctrl+C everything, wait a few seconds, or use another port (e.g. `--port 9010`, and change Mallory's `--target` to match).
- **Two laptops:** find Bob's IP with `hostname -I`. Run Mallory with `--target <Bob-IP>:9000`, and run Alice with `--host <Mallory-IP> --port 9001`. Copy the `keys/*.pub` files across first.
- **Backup if the live demo fails:** show the logs in `evidence/scenarios/` and the figures in the report.

---

## 7. Where things are

| Path | Contents |
|---|---|
| `securechat/` | The code: chat, protocol, crypto, attacker |
| `tests/` | 30 automated tests |
| `evidence/` | All proof of execution (regenerate with `./run_all.sh`) |
| `docs/CNS_Project_Report.docx` / `.pdf` | Full report (36 pages): fill in names and roll numbers |
| `docs/CNS_Technical_Paper_IEEE.docx` / `.pdf` | IEEE-format paper: fill in author names |
| `README.md` | Short technical readme |

**Still to do as a team:** fill in the placeholders, take real screenshots or a screen recording during the demo, and confirm the demo date with the faculty.
