"""Generate a long-term Ed25519 identity.

  python -m securechat.keygen alice         -> keys/alice.key, keys/alice.pub

Give your .pub file to your chat partner over a trusted channel (in person,
USB stick, read the fingerprint aloud) - this is what defeats the MITM.
"""

import argparse
from pathlib import Path

from .crypto_core import Identity


def main() -> None:
    p = argparse.ArgumentParser(description="Generate an Ed25519 identity key pair")
    p.add_argument("name")
    p.add_argument("--dir", type=Path, default=Path("keys"))
    p.add_argument("--force", action="store_true", help="overwrite an existing key")
    args = p.parse_args()
    prefix = args.dir / args.name
    if prefix.with_suffix(".key").exists() and not args.force:
        raise SystemExit(f"{prefix.with_suffix('.key')} exists (use --force to overwrite)")
    ident = Identity.generate()
    key_path, pub_path = ident.save(prefix)
    print(f"private key : {key_path}  (keep secret)")
    print(f"public key  : {pub_path}  (share with your peer)")
    print(f"fingerprint : {ident.fingerprint}")


if __name__ == "__main__":
    main()
