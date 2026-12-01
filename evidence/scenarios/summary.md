# SecureChat scenario results

Run at 2026-12-01T16:11:51 on victus (Linux 7.0.0-44-generic, Python 3.14.4)

| # | Scenario | Mode | Attack | Mallory read | Modified | Alert raised | Expected behaviour | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | No encryption, passive eavesdropper | plain | passive | 6 | 0 | none | Mallory reads every message (confidentiality broken) | PASS |
| 2 | Unauthenticated DH + AES-GCM, passive eavesdropper | dh | passive | 0 | 0 | none | Mallory sees only ciphertext; Bob gets all 3 messages | PASS |
| 3 | Unauthenticated DH, active key-swap MITM | dh | keyswap | 6 | 1 | none | Mallory decrypts everything and changes the account number; nobody notices | PASS |
| 4 | Authenticated DH (Ed25519), active key-swap MITM | authdh | keyswap | 0 | 0 | Alice | Alice detects the bad signature and aborts; nothing is sent | PASS |
| 5 | Authenticated DH, ciphertext tampering | authdh | tamper | 0 | 0 | Bob + Alice | Bob detects the tag mismatch and drops the message | PASS |
| 6 | Authenticated DH, replay attack | authdh | replay | 0 | 0 | Bob + Alice | Bob accepts message 1 once and rejects the replayed copy | PASS |
| 7 | Authenticated DH, downgrade to plaintext | authdh | downgrade | 0 | 0 | Bob + Alice | Bob refuses the downgraded HELLO; no message is exposed | PASS |
| 8 | Authenticated DH, passive eavesdropper (normal use) | authdh | passive | 0 | 0 | none | All messages delivered; Mallory reads nothing; session fingerprints match | PASS |
