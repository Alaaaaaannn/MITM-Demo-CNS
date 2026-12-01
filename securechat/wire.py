"""Wire format: every frame is a 4-byte big-endian length followed by UTF-8 JSON."""

from __future__ import annotations

import json
import socket
import struct

MAX_FRAME = 64 * 1024


class ConnectionClosed(Exception):
    """The peer closed the TCP connection."""


def encode_frame(obj: dict) -> bytes:
    data = json.dumps(obj, separators=(",", ":"), sort_keys=True).encode("utf-8")
    if len(data) > MAX_FRAME:
        raise ValueError("frame too large")
    return struct.pack(">I", len(data)) + data


def send_frame(sock: socket.socket, obj: dict) -> bytes:
    raw = encode_frame(obj)
    sock.sendall(raw)
    return raw


def _recv_exact(sock: socket.socket, n: int) -> bytes:
    buf = bytearray()
    while len(buf) < n:
        try:
            chunk = sock.recv(n - len(buf))
        except (ConnectionResetError, OSError) as exc:
            raise ConnectionClosed(str(exc)) from exc
        if not chunk:
            raise ConnectionClosed("connection closed by peer")
        buf.extend(chunk)
    return bytes(buf)


def recv_frame(sock: socket.socket) -> dict:
    (length,) = struct.unpack(">I", _recv_exact(sock, 4))
    if length > MAX_FRAME:
        raise ValueError(f"frame of {length} bytes exceeds limit")
    obj = json.loads(_recv_exact(sock, length).decode("utf-8"))
    if not isinstance(obj, dict) or "type" not in obj:
        raise ValueError("malformed frame")
    return obj


def hexdump(data: bytes, width: int = 16) -> str:
    lines = []
    for off in range(0, len(data), width):
        chunk = data[off : off + width]
        hexpart = " ".join(f"{b:02x}" for b in chunk)
        text = "".join(chr(b) if 32 <= b < 127 else "." for b in chunk)
        lines.append(f"{off:08x}  {hexpart:<{width * 3}} |{text}|")
    return "\n".join(lines)
