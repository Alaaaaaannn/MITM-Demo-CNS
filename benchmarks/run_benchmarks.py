"""Performance and security analysis for the SecureChat paper.

  python benchmarks/run_benchmarks.py            -> evidence/benchmarks/{results.json,results.md,*.png,*.csv}

Experiments
  B1  key establishment cost: X25519 vs ECDH P-256 vs RSA-2048/3072 key transport
  B2  signatures: Ed25519 vs ECDSA P-256 vs RSA-2048 PSS (sign, verify, sizes)
  B3  AEAD throughput: AES-256-GCM vs ChaCha20-Poly1305 over message sizes
  B4  end-to-end handshake latency over loopback TCP: plain vs dh vs authdh
  B5  avalanche analysis: 1-bit change of key / plaintext -> bits changed in output
  B6  per-message overhead on the wire
"""

from __future__ import annotations

import csv
import json
import os
import platform
import socket
import statistics
import sys
import threading
import time
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from cryptography.hazmat.primitives import hashes, serialization  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import ec, ed25519, padding, rsa, x25519  # noqa: E402
from cryptography.hazmat.primitives.ciphers.aead import AESGCM, ChaCha20Poly1305  # noqa: E402

import cryptography  # noqa: E402
from securechat.crypto_core import Identity  # noqa: E402
from securechat.session import Session  # noqa: E402
from securechat.wire import encode_frame  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "evidence" / "benchmarks"
COLORS = ["#2a6fdb", "#e07a1f", "#2e9e5b", "#c23b5a", "#7b5cc4"]


def timeit(fn, n: int, warmup: int = 3) -> dict:
    for _ in range(warmup):
        fn()
    samples = []
    for _ in range(n):
        t0 = time.perf_counter()
        fn()
        samples.append((time.perf_counter() - t0) * 1e3)
    samples.sort()
    return {
        "n": n,
        "median_ms": statistics.median(samples),
        "mean_ms": statistics.fmean(samples),
        "p95_ms": samples[int(0.95 * (n - 1))],
        "stdev_ms": statistics.pstdev(samples),
    }


# ----------------------------------------------------------------------------- B1
def bench_key_establishment() -> dict:
    res = {}

    def x25519_full():
        a, b = x25519.X25519PrivateKey.generate(), x25519.X25519PrivateKey.generate()
        a.exchange(b.public_key()); b.exchange(a.public_key())

    def p256_full():
        a, b = ec.generate_private_key(ec.SECP256R1()), ec.generate_private_key(ec.SECP256R1())
        a.exchange(ec.ECDH(), b.public_key()); b.exchange(ec.ECDH(), a.public_key())

    res["X25519 ECDH"] = timeit(x25519_full, 500)
    res["ECDH P-256"] = timeit(p256_full, 300)
    oaep = padding.OAEP(mgf=padding.MGF1(hashes.SHA256()), algorithm=hashes.SHA256(), label=None)
    for bits, n_kg in ((2048, 15), (3072, 6)):
        key = rsa.generate_private_key(65537, bits)
        pub = key.public_key()
        secret = os.urandom(32)
        res[f"RSA-{bits} transport"] = timeit(lambda: key.decrypt(pub.encrypt(secret, oaep), oaep), 200)
        res[f"RSA-{bits} keygen"] = timeit(lambda: rsa.generate_private_key(65537, bits), n_kg, warmup=1)
    return res


# ----------------------------------------------------------------------------- B2
def bench_signatures() -> dict:
    msg = os.urandom(32)
    out = {}
    ed = ed25519.Ed25519PrivateKey.generate()
    sig = ed.sign(msg)
    out["Ed25519"] = {"sign": timeit(lambda: ed.sign(msg), 1000), "verify": timeit(lambda: ed.public_key().verify(sig, msg), 1000),
                      "pub_bytes": 32, "sig_bytes": len(sig)}
    ecd = ec.generate_private_key(ec.SECP256R1())
    sig = ecd.sign(msg, ec.ECDSA(hashes.SHA256()))
    out["ECDSA P-256"] = {"sign": timeit(lambda: ecd.sign(msg, ec.ECDSA(hashes.SHA256())), 1000),
                          "verify": timeit(lambda: ecd.public_key().verify(sig, msg, ec.ECDSA(hashes.SHA256())), 1000),
                          "pub_bytes": 33, "sig_bytes": len(sig)}
    rk = rsa.generate_private_key(65537, 2048)
    pss = padding.PSS(mgf=padding.MGF1(hashes.SHA256()), salt_length=padding.PSS.MAX_LENGTH)
    sig = rk.sign(msg, pss, hashes.SHA256())
    pub_der = rk.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    out["RSA-2048 PSS"] = {"sign": timeit(lambda: rk.sign(msg, pss, hashes.SHA256()), 300),
                           "verify": timeit(lambda: rk.public_key().verify(sig, msg, pss, hashes.SHA256()), 1000),
                           "pub_bytes": len(pub_der), "sig_bytes": len(sig)}
    return out


# ----------------------------------------------------------------------------- B3
def bench_aead() -> list[dict]:
    rows = []
    sizes = [64, 256, 1024, 4096, 16384, 65536, 262144, 1048576]
    for name, cls in (("AES-256-GCM", AESGCM), ("ChaCha20-Poly1305", ChaCha20Poly1305)):
        aead = cls(os.urandom(32))
        nonce = os.urandom(12)
        for size in sizes:
            data = os.urandom(size)
            n = max(20, min(3000, 20_000_000 // size))
            t = timeit(lambda: aead.encrypt(nonce, data, b"aad"), n)
            rows.append({"cipher": name, "size": size, "median_ms": t["median_ms"],
                         "MBps": size / (t["median_ms"] / 1e3) / 1e6})
    return rows


# ----------------------------------------------------------------------------- B4
def bench_handshake(n: int = 400, warmup: int = 40) -> dict:
    """Modes are interleaved round-robin so CPU frequency drift affects all equally."""
    alice_id, bob_id = Identity.generate(), Identity.generate()
    modes = ("plain", "dh", "authdh")
    samples = {m: [] for m in modes}

    def one(mode: str) -> float:
        srv = socket.socket(); srv.bind(("127.0.0.1", 0)); srv.listen(1)
        port = srv.getsockname()[1]

        def bob():
            s, _ = srv.accept()
            sess = Session(s, name="bob", mode=mode, identity=bob_id, peer_public=alice_id.public_bytes)
            sess.respond(); sess.recv(); s.close()

        t = threading.Thread(target=bob); t.start()
        c = socket.create_connection(("127.0.0.1", port))
        sess = Session(c, name="alice", mode=mode, identity=alice_id, peer_public=bob_id.public_bytes)
        t0 = time.perf_counter()
        sess.initiate()
        dt = (time.perf_counter() - t0) * 1e3
        sess.close(); t.join(); srv.close()
        return dt

    for i in range(warmup + n):
        for mode in modes:
            dt = one(mode)
            if i >= warmup:
                samples[mode].append(dt)
    res = {}
    for mode in modes:
        xs = sorted(samples[mode])
        res[mode] = {"n": n, "median_ms": statistics.median(xs), "p95_ms": xs[int(0.95 * (n - 1))],
                     "mean_ms": statistics.fmean(xs)}
    return res


# ----------------------------------------------------------------------------- B5
def _bitdiff(a: bytes, b: bytes) -> int:
    return sum(bin(x ^ y).count("1") for x, y in zip(a, b))


def bench_avalanche(trials: int = 1000) -> dict:
    pt = os.urandom(64)
    nonce = os.urandom(12)
    key_ct, pt_ct, pt_tag = [], [], []
    for _ in range(trials):
        key = bytearray(os.urandom(32))
        c1 = AESGCM(bytes(key)).encrypt(nonce, pt, None)
        bit = int.from_bytes(os.urandom(2), "big") % 256
        key[bit // 8] ^= 1 << (bit % 8)
        c2 = AESGCM(bytes(key)).encrypt(nonce, pt, None)
        key_ct.append(_bitdiff(c1[:-16], c2[:-16]) / (8 * len(pt)) * 100)

        k = os.urandom(32)
        p2 = bytearray(pt)
        bit = int.from_bytes(os.urandom(2), "big") % (8 * len(pt))
        p2[bit // 8] ^= 1 << (bit % 8)
        a1, a2 = AESGCM(k).encrypt(nonce, pt, None), AESGCM(k).encrypt(nonce, bytes(p2), None)
        pt_ct.append(_bitdiff(a1[:-16], a2[:-16]))
        pt_tag.append(_bitdiff(a1[-16:], a2[-16:]) / 128 * 100)
    return {
        "trials": trials,
        "key_flip_ciphertext_bits_changed_pct": {"mean": statistics.fmean(key_ct), "stdev": statistics.pstdev(key_ct)},
        "plaintext_flip_ciphertext_bits_changed": {"mean": statistics.fmean(pt_ct), "max": max(pt_ct)},
        "plaintext_flip_tag_bits_changed_pct": {"mean": statistics.fmean(pt_tag), "stdev": statistics.pstdev(pt_tag)},
        "_samples_key": key_ct,
        "_samples_tag": pt_tag,
    }


# ----------------------------------------------------------------------------- B6
def message_overhead() -> list[dict]:
    rows = []
    for size in (1, 16, 64, 256, 1024):
        text = "x" * size
        plain = len(encode_frame({"type": "msg", "seq": 1, "text": text}))
        ct = AESGCM(os.urandom(32)).encrypt(bytes(12), text.encode(), None)
        from securechat.crypto_core import b64e
        enc = len(encode_frame({"type": "msg", "seq": 1, "ct": b64e(ct)}))
        rows.append({"plaintext_bytes": size, "plain_frame": plain, "encrypted_frame": enc, "overhead_bytes": enc - plain})
    return rows


# ----------------------------------------------------------------------------- plots
def plot_all(r: dict) -> None:
    plt.rcParams.update({"font.size": 10, "axes.spines.top": False, "axes.spines.right": False})

    ke = r["key_establishment"]
    names = ["X25519 ECDH", "ECDH P-256", "RSA-2048 transport", "RSA-3072 transport"]
    fig, ax = plt.subplots(figsize=(6.4, 3.4))
    vals = [ke[n]["median_ms"] for n in names]
    bars = ax.bar(names, vals, color=COLORS[:4])
    ax.bar_label(bars, labels=[f"{v:.3f}" for v in vals], fontsize=8)
    ax.set_ylabel("median time (ms)")
    ax.set_title("Fig. B1  Key establishment cost (both parties, excl. RSA keygen)")
    plt.xticks(fontsize=8); fig.tight_layout(); fig.savefig(OUT / "b1_key_establishment.png", dpi=200); plt.close(fig)

    sg = r["signatures"]
    fig, ax = plt.subplots(figsize=(6.4, 3.4))
    algs = list(sg)
    x = range(len(algs))
    s_vals = [sg[a]["sign"]["median_ms"] for a in algs]
    v_vals = [sg[a]["verify"]["median_ms"] for a in algs]
    b1 = ax.bar([i - 0.2 for i in x], s_vals, 0.4, label="sign", color=COLORS[0])
    b2 = ax.bar([i + 0.2 for i in x], v_vals, 0.4, label="verify", color=COLORS[1])
    ax.bar_label(b1, labels=[f"{v:.3f}" for v in s_vals], fontsize=8)
    ax.bar_label(b2, labels=[f"{v:.3f}" for v in v_vals], fontsize=8)
    ax.set_xticks(list(x), algs); ax.set_ylabel("median time (ms)"); ax.legend(frameon=False)
    ax.set_title("Fig. B2  Digital signature cost")
    fig.tight_layout(); fig.savefig(OUT / "b2_signatures.png", dpi=200); plt.close(fig)

    fig, ax = plt.subplots(figsize=(6.4, 3.4))
    for i, cipher in enumerate(("AES-256-GCM", "ChaCha20-Poly1305")):
        rows = [x for x in r["aead"] if x["cipher"] == cipher]
        ax.plot([x["size"] for x in rows], [x["MBps"] for x in rows], marker="o", label=cipher, color=COLORS[i])
    ax.set_xscale("log", base=2); ax.set_xlabel("message size (bytes)"); ax.set_ylabel("throughput (MB/s)")
    ax.legend(frameon=False); ax.set_title("Fig. B3  AEAD encryption throughput")
    fig.tight_layout(); fig.savefig(OUT / "b3_aead_throughput.png", dpi=200); plt.close(fig)

    hs = r["handshake"]
    fig, ax = plt.subplots(figsize=(6.4, 3.2))
    modes = ["plain", "dh", "authdh"]
    med = [hs[m]["median_ms"] for m in modes]
    p95 = [hs[m]["p95_ms"] for m in modes]
    b1 = ax.bar([i - 0.2 for i in range(3)], med, 0.4, label="median", color=COLORS[2])
    b2 = ax.bar([i + 0.2 for i in range(3)], p95, 0.4, label="95th percentile", color=COLORS[4])
    ax.bar_label(b1, labels=[f"{v:.2f}" for v in med], fontsize=8)
    ax.bar_label(b2, labels=[f"{v:.2f}" for v in p95], fontsize=8)
    ax.set_xticks(range(3), ["plain (no crypto)", "dh (X25519+AES-GCM)", "authdh (+Ed25519)"])
    ax.set_ylabel("handshake latency (ms)"); ax.legend(frameon=False)
    ax.set_title("Fig. B4  End-to-end handshake latency over loopback TCP")
    fig.tight_layout(); fig.savefig(OUT / "b4_handshake_latency.png", dpi=200); plt.close(fig)

    av = r["avalanche"]
    fig, axes = plt.subplots(1, 2, figsize=(7.0, 3.0))
    axes[0].hist(av["_samples_key"], bins=30, color=COLORS[0])
    axes[0].axvline(50, color="k", ls="--", lw=1)
    axes[0].set_title("1-bit KEY change:\n% ciphertext bits changed", fontsize=9)
    axes[1].hist(av["_samples_tag"], bins=30, color=COLORS[3])
    axes[1].axvline(50, color="k", ls="--", lw=1)
    axes[1].set_title("1-bit PLAINTEXT change:\n% GCM tag bits changed", fontsize=9)
    for a in axes:
        a.set_xlabel("% bits changed"); a.set_xlim(20, 80)
    axes[0].set_ylabel("trials")
    fig.suptitle("Fig. B5  Avalanche analysis of AES-256-GCM", fontsize=10)
    fig.tight_layout(); fig.savefig(OUT / "b5_avalanche.png", dpi=200); plt.close(fig)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    t_start = time.perf_counter()
    env = {"timestamp": datetime.now().isoformat(timespec="seconds"), "host": platform.node(),
           "os": f"{platform.system()} {platform.release()}", "cpu": platform.processor() or platform.machine(),
           "python": platform.python_version(), "cryptography": cryptography.__version__}
    try:
        for line in Path("/proc/cpuinfo").read_text().splitlines():
            if line.startswith("model name"):
                env["cpu"] = line.split(":", 1)[1].strip(); break
    except OSError:
        pass
    print("environment:", env)

    r = {"environment": env}
    for key, fn, label in (("key_establishment", bench_key_establishment, "B1 key establishment"),
                           ("signatures", bench_signatures, "B2 signatures"),
                           ("aead", bench_aead, "B3 AEAD throughput"),
                           ("handshake", bench_handshake, "B4 handshake latency"),
                           ("avalanche", bench_avalanche, "B5 avalanche"),
                           ("overhead", message_overhead, "B6 message overhead")):
        print(f"running {label} ...", flush=True)
        r[key] = fn()
    plot_all(r)

    with (OUT / "b3_aead_throughput.csv").open("w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=["cipher", "size", "median_ms", "MBps"]); w.writeheader(); w.writerows(r["aead"])
    clean = {k: v for k, v in r.items()}
    clean["avalanche"] = {k: v for k, v in r["avalanche"].items() if not k.startswith("_")}
    (OUT / "results.json").write_text(json.dumps(clean, indent=2))

    ke, sg, hs, av = r["key_establishment"], r["signatures"], r["handshake"], clean["avalanche"]
    md = [f"# SecureChat benchmark results\n", f"Run {env['timestamp']} on {env['cpu']}, {env['os']}, "
          f"Python {env['python']}, cryptography {env['cryptography']}\n",
          "## B1 Key establishment (median of n runs, both parties)\n", "| Method | median ms | p95 ms | n |", "|---|---|---|---|"]
    md += [f"| {k} | {v['median_ms']:.4f} | {v['p95_ms']:.4f} | {v['n']} |" for k, v in ke.items()]
    md += ["\n## B2 Signatures\n", "| Algorithm | sign ms | verify ms | public key B | signature B |", "|---|---|---|---|---|"]
    md += [f"| {k} | {v['sign']['median_ms']:.4f} | {v['verify']['median_ms']:.4f} | {v['pub_bytes']} | {v['sig_bytes']} |" for k, v in sg.items()]
    md += ["\n## B3 AEAD throughput (MB/s)\n", "| size B | AES-256-GCM | ChaCha20-Poly1305 |", "|---|---|---|"]
    for size in sorted({x["size"] for x in r["aead"]}):
        a = next(x for x in r["aead"] if x["size"] == size and x["cipher"] == "AES-256-GCM")
        c = next(x for x in r["aead"] if x["size"] == size and x["cipher"] == "ChaCha20-Poly1305")
        md.append(f"| {size} | {a['MBps']:.1f} | {c['MBps']:.1f} |")
    md += ["\n## B4 Handshake latency over loopback TCP\n", "| mode | median ms | p95 ms | n |", "|---|---|---|---|"]
    md += [f"| {k} | {v['median_ms']:.3f} | {v['p95_ms']:.3f} | {v['n']} |" for k, v in hs.items()]
    md += ["\n## B5 Avalanche (AES-256-GCM, %d trials)\n" % av["trials"],
           f"- 1-bit key change -> {av['key_flip_ciphertext_bits_changed_pct']['mean']:.2f}% of ciphertext bits change (sd {av['key_flip_ciphertext_bits_changed_pct']['stdev']:.2f})",
           f"- 1-bit plaintext change -> {av['plaintext_flip_ciphertext_bits_changed']['mean']:.2f} ciphertext bit(s) change (max {av['plaintext_flip_ciphertext_bits_changed']['max']}): CTR mode is malleable",
           f"- 1-bit plaintext change -> {av['plaintext_flip_tag_bits_changed_pct']['mean']:.2f}% of GCM tag bits change: the tag detects it",
           "\n## B6 Wire overhead per message\n", "| plaintext B | plain frame B | encrypted frame B | overhead B |", "|---|---|---|---|"]
    md += [f"| {x['plaintext_bytes']} | {x['plain_frame']} | {x['encrypted_frame']} | {x['overhead_bytes']} |" for x in r["overhead"]]
    md.append(f"\nTotal benchmark time: {time.perf_counter() - t_start:.1f} s")
    (OUT / "results.md").write_text("\n".join(md) + "\n")
    print("\n".join(md))


if __name__ == "__main__":
    main()
