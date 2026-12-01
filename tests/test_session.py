import socket
import threading

import pytest

from securechat.crypto_core import Identity
from securechat.session import ProtocolError, SecurityError, Session
from securechat.wire import send_frame


def _pair(mode, alice_pin=None, bob_pin=None, bob_mode=None):
    a_sock, b_sock = socket.socketpair()
    a_id, b_id = Identity.generate(), Identity.generate()
    alice = Session(a_sock, name="alice", mode=mode, identity=a_id,
                    peer_public=alice_pin or b_id.public_bytes)
    bob = Session(b_sock, name="bob", mode=bob_mode or mode, identity=b_id,
                  peer_public=bob_pin or a_id.public_bytes)
    return alice, bob


def _handshake(alice, bob):
    errors = {}

    def run_bob():
        try:
            bob.respond()
        except Exception as exc:  # noqa: BLE001
            errors["bob"] = exc

    t = threading.Thread(target=run_bob)
    t.start()
    try:
        alice.initiate()
    except Exception as exc:  # noqa: BLE001
        errors["alice"] = exc
        alice.sock.close()
    t.join(5)
    return errors


@pytest.mark.parametrize("mode", ["plain", "dh", "authdh"])
def test_handshake_and_bidirectional_messages(mode):
    alice, bob = _pair(mode)
    assert _handshake(alice, bob) == {}
    assert alice.peer_name == "bob" and bob.peer_name == "alice"
    for i in range(5):
        alice.send(f"hello {i} ✓")
        assert bob.recv() == f"hello {i} ✓"
        bob.send(f"reply {i}")
        assert alice.recv() == f"reply {i}"
    if mode != "plain":
        assert alice.session_fingerprint == bob.session_fingerprint
    alice.close()
    assert bob.recv() is None


def test_authdh_requires_keys():
    with pytest.raises(ValueError):
        Session(socket.socketpair()[0], name="x", mode="authdh")


def test_authdh_wrong_pinned_key_is_rejected():
    alice, bob = _pair("authdh", alice_pin=Identity.generate().public_bytes)
    errors = _handshake(alice, bob)
    assert isinstance(errors.get("alice"), SecurityError)
    assert "signature" in str(errors["alice"])


def test_responder_rejects_unknown_initiator():
    alice, bob = _pair("authdh", bob_pin=Identity.generate().public_bytes)
    errors = _handshake(alice, bob)
    assert isinstance(errors.get("bob"), SecurityError)


def test_mode_mismatch_detected():
    alice, bob = _pair("dh", bob_mode="authdh")
    errors = _handshake(alice, bob)
    assert isinstance(errors.get("bob"), SecurityError)
    assert "mode mismatch" in str(errors["bob"])


def test_ciphertext_never_contains_plaintext():
    a_sock, tap = socket.socketpair()
    alice = Session(a_sock, name="alice", mode="dh")
    alice.established = True
    from securechat.crypto_core import DirectionalCipher
    alice._tx = DirectionalCipher(b"k" * 32, b"i2r")
    alice.send("TOP-SECRET-1234")
    raw = tap.recv(65536)
    assert b"TOP-SECRET" not in raw


def test_send_before_handshake_fails():
    s = Session(socket.socketpair()[0], name="a", mode="dh")
    with pytest.raises(ProtocolError):
        s.send("x")


def test_replayed_frame_rejected():
    alice, bob = _pair("dh")
    _handshake(alice, bob)
    alice.send("one")
    assert bob.recv() == "one"
    # Re-inject a seq=1 frame by hand: must be detected as a replay.
    send_frame(alice.sock, {"type": "msg", "seq": 1, "ct": "AAAA"})
    with pytest.raises(SecurityError, match="REPLAYED"):
        bob.recv()


def test_message_gap_rejected():
    alice, bob = _pair("dh")
    _handshake(alice, bob)
    alice._send_seq = 4  # next message is seq 5, bob expects 1
    alice.send("skip")
    with pytest.raises(SecurityError, match="gap"):
        bob.recv()
