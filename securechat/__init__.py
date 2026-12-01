"""SecureChat: an end-to-end encrypted chat protocol with a man-in-the-middle lab.

Cryptography and Network Security (CNS) course project.

Modules
-------
crypto_core  X25519 key agreement, HKDF-SHA256, AES-256-GCM, Ed25519 identities
wire         length-prefixed JSON framing over TCP
session      the SecureChat handshake and message layer (plain / dh / authdh modes)
attacker     "Mallory", an attacker proxy: eavesdrop, key-swap MITM, tamper, replay, downgrade
chat         interactive command-line chat client
keygen       long-term identity key generation
scenarios    automated attack/defence scenarios that produce evidence logs
"""

__version__ = "1.0.0"
