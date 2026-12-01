"""The SecureChat protocol.

Three modes, so the effect of each security layer can be demonstrated:

  plain   no cryptography: messages travel as plaintext JSON
  dh      unauthenticated ephemeral X25519 + HKDF + AES-256-GCM
          (confidential against eavesdroppers, but vulnerable to man-in-the-middle)
  authdh  as `dh`, plus both sides sign the handshake transcript with their
          long-term Ed25519 identity keys, verified against pinned public keys

Handshake (authdh):

  Initiator (Alice)                                Responder (Bob)
  HELLO     {mode, name_A, eph_A, nonce_A}  ---->
            <----  HELLO_ACK {mode, name_B, eph_B, nonce_B, Sig_B(\"responder\"||TH)}
  FINISH    {Sig_A(\"initiator\"||TH)}           ---->

  TH            = SHA-256(protocol id, mode, every HELLO/HELLO_ACK field)
  shared secret = X25519(eph_A, eph_B)
  k_A->B, k_B->A = HKDF-SHA256(secret, salt=TH)

Messages: MSG {seq, AES-256-GCM(k_dir, nonce = seq, AAD = direction||seq)}.
The receiver insists that seq == previous + 1, which rejects replays,
reordering and deletions.
"""

from __future__ import annotations

import os
import socket
import threading
from typing import Callable, Optional

from cryptography.exceptions import InvalidTag

from .crypto_core import (
    HANDSHAKE_NONCE_LEN,
    DirectionalCipher,
    EphemeralKey,
    Identity,
    b64d,
    b64e,
    derive_session_keys,
    fingerprint,
    transcript_hash,
    verify_signature,
)
from .wire import ConnectionClosed, recv_frame, send_frame

MODES = ("plain", "dh", "authdh")


class ProtocolError(Exception):
    """The peer sent something the protocol does not allow."""


class SecurityError(ProtocolError):
    """A security check failed: the connection may be under attack."""


class Session:
    def __init__(
        self,
        sock: socket.socket,
        *,
        name: str,
        mode: str,
        identity: Optional[Identity] = None,
        peer_public: Optional[bytes] = None,
        log: Optional[Callable[[str], None]] = None,
    ):
        if mode not in MODES:
            raise ValueError(f"mode must be one of {MODES}")
        if mode == "authdh" and (identity is None or peer_public is None):
            raise ValueError("authdh mode needs our identity and the peer's pinned public key")
        self.sock = sock
        try:  # small chat frames: disable Nagle's algorithm to avoid ~40 ms stalls
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except OSError:
            pass  # not a TCP socket (e.g. socketpair in tests)
        self.name = name
        self.mode = mode
        self.identity = identity
        self.peer_public = peer_public
        self.peer_name: Optional[str] = None
        self.session_fingerprint: Optional[str] = None
        self.established = False
        self.log = log or (lambda _msg: None)
        self._tx: Optional[DirectionalCipher] = None
        self._rx: Optional[DirectionalCipher] = None
        self._send_seq = 0
        self._recv_seq = 0
        self._send_lock = threading.Lock()

    # ------------------------------------------------------------------ helpers
    def _expect(self, frame_type: str) -> dict:
        try:
            frame = recv_frame(self.sock)
        except ConnectionClosed as exc:
            raise ProtocolError(f"peer closed the connection during the handshake (waiting for {frame_type!r})") from exc
        if frame.get("type") == "error":
            raise SecurityError(f"peer aborted: {frame.get('reason')}")
        if frame.get("type") != frame_type:
            raise ProtocolError(f"expected {frame_type!r}, got {frame.get('type')!r}")
        return frame

    def _abort(self, reason: str) -> None:
        try:
            send_frame(self.sock, {"type": "error", "reason": reason})
        except OSError:
            pass
        raise SecurityError(reason)

    def _install_keys(self, shared: bytes, th: bytes, initiator: bool) -> None:
        k_i2r, k_r2i = derive_session_keys(shared, th)
        if initiator:
            self._tx, self._rx = DirectionalCipher(k_i2r, b"i2r"), DirectionalCipher(k_r2i, b"r2i")
        else:
            self._tx, self._rx = DirectionalCipher(k_r2i, b"r2i"), DirectionalCipher(k_i2r, b"i2r")
        self.session_fingerprint = fingerprint(th)
        self.log(f"derived AES-256-GCM session keys via HKDF-SHA256; session fingerprint {self.session_fingerprint}")

    # ------------------------------------------------------------------ handshake
    def initiate(self) -> None:
        """Run the handshake as the connecting party (Alice)."""
        nonce = os.urandom(HANDSHAKE_NONCE_LEN)
        eph = EphemeralKey() if self.mode != "plain" else None
        hello = {"type": "hello", "mode": self.mode, "name": self.name, "nonce": b64e(nonce)}
        if eph:
            hello["eph"] = b64e(eph.public_bytes)
            self.log(f"sending HELLO with ephemeral X25519 key {eph.public_bytes.hex()[:16]}...")
        else:
            self.log("sending HELLO (plaintext mode, no keys)")
        send_frame(self.sock, hello)

        ack = self._expect("hello_ack")
        if ack.get("mode") != self.mode:
            self._abort(f"mode mismatch: we use {self.mode!r}, peer offered {ack.get('mode')!r} (possible downgrade)")
        self.peer_name = str(ack["name"])
        resp_nonce = b64d(ack["nonce"])

        if self.mode == "plain":
            send_frame(self.sock, {"type": "finish"})
            self.established = True
            self.log(f"plaintext session with {self.peer_name} established (NO protection)")
            return

        resp_eph = b64d(ack["eph"])
        th = transcript_hash(self.mode, self.name, eph.public_bytes, nonce, self.peer_name, resp_eph, resp_nonce)

        if self.mode == "authdh":
            sig = b64d(ack.get("sig", ""))
            if not verify_signature(self.peer_public, sig, b"responder" + th):
                self._abort("responder's Ed25519 signature does not verify against the pinned key "
                            "- possible MAN-IN-THE-MIDDLE, handshake aborted")
            self.log(f"verified {self.peer_name}'s Ed25519 signature over the handshake transcript")

        self._install_keys(eph.exchange(resp_eph), th, initiator=True)
        finish = {"type": "finish"}
        if self.mode == "authdh":
            finish["sig"] = b64e(self.identity.sign(b"initiator" + th))
        send_frame(self.sock, finish)
        self.established = True
        self.log(f"secure session with {self.peer_name} established (mode={self.mode})")

    def respond(self) -> None:
        """Run the handshake as the listening party (Bob)."""
        hello = self._expect("hello")
        if hello.get("mode") != self.mode:
            self._abort(f"mode mismatch: we require {self.mode!r}, peer offered {hello.get('mode')!r} (possible downgrade)")
        self.peer_name = str(hello["name"])
        init_nonce = b64d(hello["nonce"])
        nonce = os.urandom(HANDSHAKE_NONCE_LEN)
        ack = {"type": "hello_ack", "mode": self.mode, "name": self.name, "nonce": b64e(nonce)}

        if self.mode == "plain":
            send_frame(self.sock, ack)
            self._expect("finish")
            self.established = True
            self.log(f"plaintext session with {self.peer_name} established (NO protection)")
            return

        init_eph = b64d(hello["eph"])
        self.log(f"received HELLO from {self.peer_name} with ephemeral key {init_eph.hex()[:16]}...")
        eph = EphemeralKey()
        th = transcript_hash(self.mode, self.peer_name, init_eph, init_nonce, self.name, eph.public_bytes, nonce)
        ack["eph"] = b64e(eph.public_bytes)
        if self.mode == "authdh":
            ack["sig"] = b64e(self.identity.sign(b"responder" + th))
        send_frame(self.sock, ack)

        finish = self._expect("finish")
        if self.mode == "authdh":
            sig = b64d(finish.get("sig", ""))
            if not verify_signature(self.peer_public, sig, b"initiator" + th):
                self._abort("initiator's Ed25519 signature does not verify against the pinned key "
                            "- possible MAN-IN-THE-MIDDLE, handshake aborted")
            self.log(f"verified {self.peer_name}'s Ed25519 signature over the handshake transcript")
        self._install_keys(eph.exchange(init_eph), th, initiator=False)
        self.established = True
        self.log(f"secure session with {self.peer_name} established (mode={self.mode})")

    # ------------------------------------------------------------------ messages
    def send(self, text: str) -> None:
        if not self.established:
            raise ProtocolError("handshake not complete")
        with self._send_lock:
            self._send_seq += 1
            seq = self._send_seq
            if self.mode == "plain":
                frame = {"type": "msg", "seq": seq, "text": text}
            else:
                frame = {"type": "msg", "seq": seq, "ct": b64e(self._tx.encrypt(seq, text.encode("utf-8")))}
            send_frame(self.sock, frame)

    def recv(self) -> Optional[str]:
        """Return the next message, or None when the peer has left."""
        if not self.established:
            raise ProtocolError("handshake not complete")
        try:
            frame = recv_frame(self.sock)
        except ConnectionClosed:
            return None
        ftype = frame.get("type")
        if ftype == "bye":
            return None
        if ftype == "error":
            raise SecurityError(f"peer aborted: {frame.get('reason')}")
        if ftype != "msg":
            raise ProtocolError(f"unexpected frame {ftype!r}")
        seq = int(frame["seq"])
        expected = self._recv_seq + 1
        if seq < expected:
            self._abort(f"REPLAYED message detected (seq {seq}, expected {expected}) - dropped, session closed")
        if seq > expected:
            self._abort(f"message gap detected (seq {seq}, expected {expected}) - possible deletion")
        if self.mode == "plain":
            text = str(frame["text"])
        else:
            try:
                text = self._rx.decrypt(seq, b64d(frame["ct"])).decode("utf-8")
            except (InvalidTag, ValueError):
                self._abort(f"AES-GCM authentication tag mismatch on message {seq} "
                            "- message was TAMPERED with, session closed")
        self._recv_seq = seq
        return text

    def close(self) -> None:
        try:
            if self.established:
                send_frame(self.sock, {"type": "bye"})
        except OSError:
            pass
        try:
            self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        self.sock.close()
