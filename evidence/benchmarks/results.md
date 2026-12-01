# SecureChat benchmark results

Run 2026-12-01T16:11:51 on Intel(R) Core(TM) 5 210H, Linux 7.0.0-44-generic, Python 3.14.4, cryptography 50.0.2

## B1 Key establishment (median of n runs, both parties)

| Method | median ms | p95 ms | n |
|---|---|---|---|
| X25519 ECDH | 0.1111 | 0.1192 | 500 |
| ECDH P-256 | 0.1465 | 0.1577 | 300 |
| RSA-2048 transport | 0.5244 | 0.5412 | 200 |
| RSA-2048 keygen | 35.5287 | 63.3151 | 15 |
| RSA-3072 transport | 1.5907 | 1.8094 | 200 |
| RSA-3072 keygen | 143.1462 | 202.7008 | 6 |

## B2 Signatures

| Algorithm | sign ms | verify ms | public key B | signature B |
|---|---|---|---|---|
| Ed25519 | 0.0267 | 0.0884 | 32 | 64 |
| ECDSA P-256 | 0.0215 | 0.0691 | 33 | 72 |
| RSA-2048 PSS | 0.5046 | 0.0262 | 294 | 256 |

## B3 AEAD throughput (MB/s)

| size B | AES-256-GCM | ChaCha20-Poly1305 |
|---|---|---|
| 64 | 119.0 | 84.5 |
| 256 | 452.3 | 275.9 |
| 1024 | 1414.4 | 838.7 |
| 4096 | 3197.5 | 1541.0 |
| 16384 | 4841.6 | 2005.5 |
| 65536 | 5401.9 | 2135.6 |
| 262144 | 5513.1 | 2165.7 |
| 1048576 | 5373.9 | 2144.3 |

## B4 Handshake latency over loopback TCP

| mode | median ms | p95 ms | n |
|---|---|---|---|
| plain | 0.342 | 0.805 | 400 |
| dh | 1.039 | 2.124 | 400 |
| authdh | 1.472 | 3.106 | 400 |

## B5 Avalanche (AES-256-GCM, 1000 trials)

- 1-bit key change -> 50.08% of ciphertext bits change (sd 2.28)
- 1-bit plaintext change -> 1.00 ciphertext bit(s) change (max 1): CTR mode is malleable
- 1-bit plaintext change -> 49.94% of GCM tag bits change: the tag detects it

## B6 Wire overhead per message

| plaintext B | plain frame B | encrypted frame B | overhead B |
|---|---|---|---|
| 1 | 37 | 58 | 21 |
| 16 | 52 | 78 | 26 |
| 64 | 100 | 142 | 42 |
| 256 | 292 | 398 | 106 |
| 1024 | 1060 | 1422 | 362 |

Total benchmark time: 6.7 s
