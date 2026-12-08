# SecureChat benchmark results

Run 2026-12-02T13:53:26 on Intel(R) Core(TM) 5 210H, Linux 7.0.0-44-generic, Python 3.14.4, cryptography 50.0.2

## B1 Key establishment (median of n runs, both parties)

| Method | median ms | p95 ms | n |
|---|---|---|---|
| X25519 ECDH | 0.1916 | 0.2518 | 500 |
| ECDH P-256 | 0.2497 | 0.2683 | 300 |
| RSA-2048 transport | 0.8782 | 0.9276 | 200 |
| RSA-2048 keygen | 43.6108 | 154.6848 | 15 |
| RSA-3072 transport | 2.5151 | 2.7427 | 200 |
| RSA-3072 keygen | 195.8711 | 490.4934 | 6 |

## B2 Signatures

| Algorithm | sign ms | verify ms | public key B | signature B |
|---|---|---|---|---|
| Ed25519 | 0.0460 | 0.1399 | 32 | 64 |
| ECDSA P-256 | 0.0340 | 0.1103 | 33 | 71 |
| RSA-2048 PSS | 0.7967 | 0.0415 | 294 | 256 |

## B3 AEAD throughput (MB/s)

| size B | AES-256-GCM | ChaCha20-Poly1305 |
|---|---|---|
| 64 | 75.3 | 59.0 |
| 256 | 286.4 | 195.3 |
| 1024 | 836.6 | 576.9 |
| 4096 | 1839.2 | 1002.2 |
| 16384 | 2806.4 | 1265.5 |
| 65536 | 3128.2 | 1350.6 |
| 262144 | 3226.3 | 1371.4 |
| 1048576 | 3419.4 | 1365.2 |

## B4 Handshake latency over loopback TCP

| mode | median ms | p95 ms | n |
|---|---|---|---|
| plain | 0.134 | 0.346 | 400 |
| dh | 0.429 | 0.871 | 400 |
| authdh | 0.711 | 1.376 | 400 |

## B5 Avalanche (AES-256-GCM, 1000 trials)

- 1-bit key change -> 50.05% of ciphertext bits change (sd 2.21)
- 1-bit plaintext change -> 1.00 ciphertext bit(s) change (max 1): CTR mode is malleable
- 1-bit plaintext change -> 50.12% of GCM tag bits change: the tag detects it

## B6 Wire overhead per message

| plaintext B | plain frame B | encrypted frame B | overhead B |
|---|---|---|---|
| 1 | 37 | 58 | 21 |
| 16 | 52 | 78 | 26 |
| 64 | 100 | 142 | 42 |
| 256 | 292 | 398 | 106 |
| 1024 | 1060 | 1422 | 362 |

Total benchmark time: 8.1 s
