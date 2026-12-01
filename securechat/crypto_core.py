"""Cryptographic building blocks for SecureChat.

Everything here is a thin, explicit wrapper around the `cryptography` library
(OpenSSL backend) so that each step of the protocol is visible:

* Ed25519         long-term identity keys and transcript signatures (authentication)
* X25519          ephemeral Diffie-Hellman key agreement (forward secrecy)
* SHA-256         transcript hashing and key fingerprints
* HKDF-SHA256     derivation of two independent directional session keys
* AES-256-GCM     authenticated encryption of chat messages (confidentiality + integrity)
"""

from __future__ import annotations

import base64
import hashlib
import os
from pathlib import Path

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import (
    Ed25519PrivateKey,
    Ed25519PublicKey,
)
from cryptography.hazmat.primitives.asymmetric.x25519 import (
    X25519PrivateKey,
    X25519PublicKey,
)
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

PROTOCOL_ID = b"CNS-SecureChat-v1"
HANDSHAKE_NONCE_LEN = 32
KEY_LEN = 32  # AES-256


# --------------------------------------------------------------------------- helpers
def b64e(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def b64d(text: str) -> bytes:
    return base64.b64decode(text.encode("ascii"), validate=True)


def _raw_public(key) -> bytes:
    return key.public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)


def fingerprint(data: bytes) -> str:
    """Human-comparable fingerprint (first 128 bits of SHA-256, grouped)."""
    digest = hashlib.sha256(data).hexdigest()[:32]
    return ":".join(digest[i : i + 4] for i in range(0, 32, 4))


# --------------------------------------------------------------------------- identities
class Identity:
    """A long-term Ed25519 signing identity."""

    def __init__(self, private_key: Ed25519PrivateKey):
        self._private = private_key
        self.public_bytes = _raw_public(private_key.public_key())

    @classmethod
    def generate(cls) -> "Identity":
        return cls(Ed25519PrivateKey.generate())

    @property
    def fingerprint(self) -> str:
        return fingerprint(self.public_bytes)

    def sign(self, data: bytes) -> bytes:
        return self._private.sign(data)

    def save(self, prefix: Path) -> tuple[Path, Path]:
        """Write <prefix>.key (private, PKCS#8 PEM, mode 600) and <prefix>.pub."""
        prefix = Path(prefix)
        prefix.parent.mkdir(parents=True, exist_ok=True)
        key_path, pub_path = prefix.with_suffix(".key"), prefix.with_suffix(".pub")
        key_path.write_bytes(
            self._private.private_bytes(
                serialization.Encoding.PEM,
                serialization.PrivateFormat.PKCS8,
                serialization.NoEncryption(),
            )
        )
        os.chmod(key_path, 0o600)
        pub_path.write_bytes(
            self._private.public_key().public_bytes(
                serialization.Encoding.PEM,
                serialization.PublicFormat.SubjectPublicKeyInfo,
            )
        )
        return key_path, pub_path

    @classmethod
    def load(cls, key_path: Path) -> "Identity":
        key = serialization.load_pem_private_key(Path(key_path).read_bytes(), password=None)
        if not isinstance(key, Ed25519PrivateKey):
            raise ValueError(f"{key_path} is not an Ed25519 private key")
        return cls(key)


def load_public_key(pub_path: Path) -> bytes:
    """Load a pinned peer public key (.pub PEM) and return its raw 32 bytes."""
    key = serialization.load_pem_public_key(Path(pub_path).read_bytes())
    if not isinstance(key, Ed25519PublicKey):
        raise ValueError(f"{pub_path} is not an Ed25519 public key")
    return _raw_public(key)


def verify_signature(public_raw: bytes, signature: bytes, data: bytes) -> bool:
    try:
        Ed25519PublicKey.from_public_bytes(public_raw).verify(signature, data)
        return True
    except (InvalidSignature, ValueError):
        return False


# --------------------------------------------------------------------------- key agreement
class EphemeralKey:
    """A one-time X25519 key pair (discarded after the handshake -> forward secrecy)."""

    def __init__(self):
        self._private = X25519PrivateKey.generate()
        self.public_bytes = _raw_public(self._private.public_key())

    def exchange(self, peer_public: bytes) -> bytes:
        shared = self._private.exchange(X25519PublicKey.from_public_bytes(peer_public))
        if shared == bytes(len(shared)):  # low-order point -> all-zero secret
            raise ValueError("invalid peer public key (all-zero shared secret)")
        return shared


def transcript_hash(
    mode: str,
    init_name: str,
    init_eph: bytes,
    init_nonce: bytes,
    resp_name: str,
    resp_eph: bytes,
    resp_nonce: bytes,
) -> bytes:
    """SHA-256 over every handshake field, each length-prefixed (no ambiguity)."""
    h = hashlib.sha256()
    for field in (
        PROTOCOL_ID,
        mode.encode(),
        init_name.encode(),
        init_eph,
        init_nonce,
        resp_name.encode(),
        resp_eph,
        resp_nonce,
    ):
        h.update(len(field).to_bytes(4, "big"))
        h.update(field)
    return h.digest()


def derive_session_keys(shared_secret: bytes, transcript: bytes) -> tuple[bytes, bytes]:
    """HKDF-SHA256 -> (initiator->responder key, responder->initiator key)."""
    okm = HKDF(
        algorithm=hashes.SHA256(),
        length=2 * KEY_LEN,
        salt=transcript,
        info=PROTOCOL_ID + b" session keys",
    ).derive(shared_secret)
    return okm[:KEY_LEN], okm[KEY_LEN:]


# --------------------------------------------------------------------------- message encryption
class DirectionalCipher:
    """AES-256-GCM for one direction of traffic.

    The 96-bit GCM nonce is 32 zero bits || the 64-bit message sequence number.
    Each direction has its own key, so a (key, nonce) pair is never reused.
    The direction label and sequence number are bound in as associated data.
    """

    def __init__(self, key: bytes, label: bytes):
        if len(key) != KEY_LEN:
            raise ValueError("AES-256 key must be 32 bytes")
        self._aead = AESGCM(key)
        self.label = label

    @staticmethod
    def nonce(seq: int) -> bytes:
        return bytes(4) + seq.to_bytes(8, "big")

    def _aad(self, seq: int) -> bytes:
        return PROTOCOL_ID + b"|" + self.label + b"|" + seq.to_bytes(8, "big")

    def encrypt(self, seq: int, plaintext: bytes) -> bytes:
        return self._aead.encrypt(self.nonce(seq), plaintext, self._aad(seq))

    def decrypt(self, seq: int, ciphertext: bytes) -> bytes:
        """Raises cryptography.exceptions.InvalidTag if anything was modified."""
        return self._aead.decrypt(self.nonce(seq), ciphertext, self._aad(seq))
