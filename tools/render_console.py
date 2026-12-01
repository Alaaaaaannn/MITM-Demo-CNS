"""Render real scenario log files as terminal-style PNG figures for the report.

  python tools/render_console.py evidence/scenarios/scenario3_dh_keyswap.log out.png --grep "MALLORY|RESULT"
"""

import argparse
import re
import textwrap
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ACTOR_COLORS = {"ALICE": "#7cc4ff", "BOB": "#8be28b", "MALLORY": "#ff7b7b", "RESULT": "#ffd866", "SETUP": "#b0b0b0"}


def render(lines: list[str], out: Path, title: str, width: int = 118) -> None:
    wrapped = []
    for line in lines:
        m = re.search(r"\[(\w+)\s*\]", line)
        color = ACTOR_COLORS.get(m.group(1), "#e6e6e6") if m else "#e6e6e6"
        if "SECURITY ALERT" in line or "MODIFIED" in line or "PLAINTEXT READ" in line or "DECRYPTED" in line:
            color = "#ff5f5f" if m and m.group(1) == "MALLORY" else "#ffb86c"
        for i, part in enumerate(textwrap.wrap(line, width) or [""]):
            wrapped.append(("    " + part if i else part, color))
    h = 0.6 + 0.175 * (len(wrapped) + 2)
    fig = plt.figure(figsize=(13, h), facecolor="#1e1f24")
    fig.text(0.01, 1 - 0.25 / h, f"● ● ●   {title}", color="#9da5b4", family="monospace", fontsize=9, va="top")
    for i, (text, color) in enumerate(wrapped):
        fig.text(0.01, 1 - (0.6 + 0.175 * i) / h, text, color=color, family="monospace", fontsize=8.2, va="top")
    fig.savefig(out, dpi=150, facecolor=fig.get_facecolor())
    plt.close(fig)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("log", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--grep", help="regex: keep only matching lines")
    p.add_argument("--title")
    args = p.parse_args()
    lines = args.log.read_text().splitlines()
    if args.grep:
        lines = [ln for ln in lines if re.search(args.grep, ln)]
    lines = [re.sub(r"^\d\d:\d\d:\d\d\.\d+ \+ ?", "", ln) for ln in lines]
    render(lines, args.out, args.title or f"$ python -m securechat.scenarios   ({args.log.name})")


if __name__ == "__main__":
    main()
