"""Draw the architecture and protocol sequence diagrams used in the report and paper."""

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import FancyBboxPatch  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "evidence" / "figures"
OUT.mkdir(parents=True, exist_ok=True)
INK, BLUE, GREEN, RED, GREY = "#1f2430", "#2a6fdb", "#2e9e5b", "#c23b5a", "#8a8f99"


def box(ax, x, y, w, h, text, color, fs=9, weight="normal"):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.08",
                                fc=color + "18", ec=color, lw=1.4))
    ax.text(x + w / 2, y + h / 2, text, ha="center", va="center", fontsize=fs, color=INK, weight=weight)


def arrow(ax, x1, y1, x2, y2, text="", color=INK, fs=8, dy=0.12, style="-|>", ls="-"):
    ax.annotate("", xy=(x2, y2), xytext=(x1, y1),
                arrowprops=dict(arrowstyle=style, color=color, lw=1.3, ls=ls, shrinkA=0, shrinkB=0))
    if text:
        ax.text((x1 + x2) / 2, (y1 + y2) / 2 + dy, text, ha="center", va="bottom", fontsize=fs, color=color)


def architecture():
    fig, ax = plt.subplots(figsize=(8, 3.6))
    ax.set_xlim(0, 10); ax.set_ylim(0, 4.6); ax.axis("off")
    stack = ["chat.py  (CLI / UI)", "session.py  (handshake, seq. numbers)", "crypto_core.py  (X25519, Ed25519,\nHKDF, AES-256-GCM)", "wire.py  (length-prefixed JSON)", "TCP socket"]
    for col, (x, who, color) in enumerate(((0.2, "Alice (initiator)", BLUE), (7.0, "Bob (responder)", GREEN))):
        ax.text(x + 1.4, 4.4, who, ha="center", fontsize=10, weight="bold", color=color)
        for i, layer in enumerate(stack):
            box(ax, x, 3.55 - i * 0.82, 2.8, 0.66, layer, color, fs=7.6)
    box(ax, 3.75, 0.25, 2.5, 1.05, "Mallory (attacker.py)\npassive | keyswap | tamper\nreplay | downgrade", RED, fs=7.6)
    arrow(ax, 3.0, 0.55, 3.75, 0.75, color=GREY, style="<|-|>")
    arrow(ax, 6.25, 0.75, 7.0, 0.55, color=GREY, style="<|-|>")
    ax.text(5.0, 1.55, "untrusted network\n(attacker controls every byte)", ha="center", fontsize=8, color=RED, style="italic")
    ax.annotate("", xy=(7.0, 2.5), xytext=(3.0, 2.5),
                arrowprops=dict(arrowstyle="<|-|>", color=BLUE, lw=1.2, ls="--"))
    ax.text(5.0, 2.6, "logical end-to-end secure channel", ha="center", fontsize=8, color=BLUE)
    fig.tight_layout(); fig.savefig(OUT / "diagram_architecture.png", dpi=220); plt.close(fig)


def handshake():
    fig, ax = plt.subplots(figsize=(8, 5.2))
    ax.set_xlim(0, 10); ax.set_ylim(0, 10.4); ax.axis("off")
    xa, xb = 1.4, 8.6
    for x, name, color in ((xa, "Alice (initiator)", BLUE), (xb, "Bob (responder)", GREEN)):
        box(ax, x - 1.15, 9.55, 2.3, 0.65, name, color, fs=9, weight="bold")
        ax.plot([x, x], [0.3, 9.55], color=color, lw=1, ls=":")
    notes_a = [(9.0, "eph_A <- X25519 keygen\nnonce_A <- 32 random bytes")]
    notes_b = [(7.35, "eph_B, nonce_B\nTH = SHA-256(id, mode, names,\n  eph_A, nonce_A, eph_B, nonce_B)\nsig_B = Ed25519(sk_B, 'responder'||TH)")]
    for y, t in notes_a:
        ax.text(xa + 0.15, y, t, fontsize=7.4, va="top", color=INK, family="monospace")
    for y, t in notes_b:
        ax.text(xb - 0.15, y, t, fontsize=7.4, va="top", ha="right", color=INK, family="monospace")
    arrow(ax, xa, 8.0, xb, 8.0, "HELLO {mode, name_A, eph_A, nonce_A}", BLUE)
    arrow(ax, xb, 5.55, xa, 5.55, "HELLO_ACK {mode, name_B, eph_B, nonce_B, sig_B}", GREEN)
    ax.text(xa + 0.15, 5.25, "verify sig_B with PINNED pk_B\n  -> abort if invalid (MITM)\nsig_A = Ed25519(sk_A,'initiator'||TH)",
            fontsize=7.4, va="top", color=INK, family="monospace")
    arrow(ax, xa, 3.85, xb, 3.85, "FINISH {sig_A}", BLUE)
    ax.text(xb - 0.15, 3.55, "verify sig_A with PINNED pk_A", fontsize=7.4, va="top", ha="right", family="monospace", color=INK)
    ax.text(5.0, 2.75, "both:  ss = X25519(eph, eph_peer);   k_A->B || k_B->A = HKDF-SHA256(ss, salt=TH)",
            ha="center", fontsize=7.6, family="monospace", color=INK,
            bbox=dict(boxstyle="round,pad=0.3", fc="#f4f6fa", ec=GREY))
    arrow(ax, xa, 1.75, xb, 1.75, "MSG {seq, AES-256-GCM(k_A->B, nonce=seq, AAD='i2r'||seq)}", BLUE)
    arrow(ax, xb, 0.75, xa, 0.75, "MSG {seq, AES-256-GCM(k_B->A, nonce=seq, AAD='r2i'||seq)}", GREEN)
    fig.tight_layout(); fig.savefig(OUT / "diagram_handshake.png", dpi=220); plt.close(fig)


def mitm():
    fig, ax = plt.subplots(figsize=(8, 3.4))
    ax.set_xlim(0, 10); ax.set_ylim(0, 6.2); ax.axis("off")
    xa, xm, xb = 1.0, 5.0, 9.0
    for x, name, color in ((xa, "Alice", BLUE), (xm, "Mallory", RED), (xb, "Bob", GREEN)):
        box(ax, x - 0.75, 5.4, 1.5, 0.6, name, color, fs=9, weight="bold")
        ax.plot([x, x], [0.2, 5.4], color=color, lw=1, ls=":")
    arrow(ax, xa, 4.7, xm, 4.7, "HELLO eph_A", BLUE, fs=7.6)
    arrow(ax, xm, 4.7, xb, 4.7, "HELLO eph_M1  (swapped)", RED, fs=7.6)
    arrow(ax, xb, 3.7, xm, 3.7, "ACK eph_B, sig_B", GREEN, fs=7.6)
    arrow(ax, xm, 3.7, xa, 3.7, "ACK eph_M2, sig_M (forged)", RED, fs=7.6)
    ax.text(xa + 0.1, 3.1, "dh mode: no check ->\nkey K1 = DH(A, M2)", fontsize=7.4, va="top", color=INK)
    ax.text(xb - 0.1, 3.1, "key K2 = DH(M1, B)", fontsize=7.4, va="top", ha="right", color=INK)
    ax.text(xm, 2.85, "Mallory knows K1 and K2:\ndecrypt -> read/modify -> re-encrypt", fontsize=7.4, ha="center", va="top", color=RED,
            bbox=dict(boxstyle="round,pad=0.3", fc="white", ec=RED, lw=0.8))
    ax.text(xa + 0.1, 1.35, "authdh mode: Verify(pk_B, sig_M) FAILS\n-> SECURITY ALERT, abort before any message",
            fontsize=7.6, va="top", color=RED, weight="bold")
    fig.tight_layout(); fig.savefig(OUT / "diagram_mitm.png", dpi=220); plt.close(fig)


if __name__ == "__main__":
    architecture(); handshake(); mitm()
    print("diagrams written to", OUT)
