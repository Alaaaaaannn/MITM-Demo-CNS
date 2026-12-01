import os

import pytest
from cryptography.exceptions import InvalidTag

from securechat.crypto_core import (
    DirectionalCipher,
    EphemeralKey,
    Identity,
    b64d,
    b64e,
    derive_session_keys,
    fingerprint,
    load_public_key,
    transcript_hash,
    verify_signature,
)


def test_base64_roundtrip():
    data = os.urandom(100)
    assert b64d(b64e(data)) == data


def test_fingerprint_format_and_determinism():
    fp = fingerprint(b"hello")
    assert fp == fingerprint(b"hello")
    assert len(fp.split(":")) == 8 and all(len(g) == 4 for g in fp.split(":"))
    assert fp != fingerprint(b"hellO")


def test_x25519_both_sides_agree():
    a, b = EphemeralKey(), EphemeralKey()
    assert a.exchange(b.public_bytes) == b.exchange(a.public_bytes)
    assert len(a.public_bytes) == 32


def test_x25519_rejects_low_order_point():
    with pytest.raises(ValueError):
        EphemeralKey().exchange(bytes(32))


def test_ed25519_sign_verify_and_reject():
    ident, other = Identity.generate(), Identity.generate()
    sig = ident.sign(b"transcript")
    assert verify_signature(ident.public_bytes, sig, b"transcript")
    assert not verify_signature(ident.public_bytes, sig, b"transcripT")
    assert not verify_signature(other.public_bytes, sig, b"transcript")
    assert not verify_signature(ident.public_bytes, b"", b"transcript")


def test_identity_save_load(tmp_path):
    ident = Identity.generate()
    key_path, pub_path = ident.save(tmp_path / "alice")
    assert oct(key_path.stat().st_mode)[-3:] == "600"
    assert Identity.load(key_path).public_bytes == ident.public_bytes
    assert load_public_key(pub_path) == ident.public_bytes


def test_transcript_hash_is_unambiguous():
    # Moving a byte between adjacent fields must change the hash (length prefixes).
    h1 = transcript_hash("dh", "ab", b"c", b"n1", "bob", b"e", b"n2")
    h2 = transcript_hash("dh", "a", b"bc", b"n1", "bob", b"e", b"n2")
    assert h1 != h2


def test_session_keys_are_distinct_and_bound_to_transcript():
    secret = os.urandom(32)
    k1, k2 = derive_session_keys(secret, b"T" * 32)
    assert len(k1) == len(k2) == 32 and k1 != k2
    assert derive_session_keys(secret, b"U" * 32) != (k1, k2)


def test_aes_gcm_roundtrip_and_tamper_detection():
    key = os.urandom(32)
    tx, rx = DirectionalCipher(key, b"i2r"), DirectionalCipher(key, b"i2r")
    ct = tx.encrypt(1, b"secret message")
    assert rx.decrypt(1, ct) == b"secret message"
    assert len(ct) == len(b"secret message") + 16  # 128-bit tag
    bad = bytearray(ct); bad[0] ^= 1
    with pytest.raises(InvalidTag):
        rx.decrypt(1, bytes(bad))


def test_aes_gcm_binds_sequence_number_and_direction():
    key = os.urandom(32)
    ct = DirectionalCipher(key, b"i2r").encrypt(5, b"x")
    with pytest.raises(InvalidTag):
        DirectionalCipher(key, b"i2r").decrypt(6, ct)  # wrong seq
    with pytest.raises(InvalidTag):
        DirectionalCipher(key, b"r2i").decrypt(5, ct)  # reflected to other direction


def test_nonces_unique_per_sequence():
    assert len({DirectionalCipher.nonce(i) for i in range(1000)}) == 1000
    assert len(DirectionalCipher.nonce(1)) == 12
