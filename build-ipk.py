#!/usr/bin/env python3
"""Zero-dependency OpenWrt .ipk packager (works on macOS and Linux)."""

from __future__ import annotations

import gzip
import io
import os
import sys
import tarfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
DATA_SRC = ROOT_DIR / "root"
CTRL_SRC = ROOT_DIR / "control"
DIST_DIR = ROOT_DIR / "dist"


def make_tar_gz(entries: list[tuple[str, bytes, int, bool]]) -> bytes:
    """Create a reproducible tar.gz archive with root:root ownership."""
    raw_buf = io.BytesIO()
    with tarfile.open(fileobj=raw_buf, mode="w", format=tarfile.GNU_FORMAT) as tf:
        for arcname, content, mode, is_dir in sorted(entries, key=lambda x: x[0]):
            ti = tarfile.TarInfo(name=arcname)
            ti.uid = 0
            ti.gid = 0
            ti.uname = "root"
            ti.gname = "root"
            ti.mtime = 1766620800
            ti.mode = mode
            if is_dir:
                ti.type = tarfile.DIRTYPE
                ti.size = 0
                tf.addfile(ti)
            else:
                ti.type = tarfile.REGTYPE
                ti.size = len(content)
                tf.addfile(ti, io.BytesIO(content))

    gz_buf = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=gz_buf, mtime=0, compresslevel=9) as gz:
        gz.write(raw_buf.getvalue())
    return gz_buf.getvalue()


def collect_data() -> tuple[bytes, int]:
    entries: list[tuple[str, bytes, int, bool]] = [("./", b"", 0o755, True)]
    installed_size = 0
    seen_dirs = {"./"}

    for path in sorted(DATA_SRC.rglob("*")):
        rel = path.relative_to(DATA_SRC).as_posix()
        arc = f"./{rel}"
        if path.is_dir():
            arc_dir = arc + "/"
            if arc_dir not in seen_dirs:
                seen_dirs.add(arc_dir)
                entries.append((arc_dir, b"", 0o755, True))
        elif path.is_file():
            data = path.read_bytes()
            installed_size += len(data)
            is_exec = (
                rel.startswith("usr/libexec/")
                or rel.startswith("usr/share/rpcd/ucode/")
                or os.access(path, os.X_OK)
            )
            mode = 0o755 if is_exec else 0o644
            entries.append((arc, data, mode, False))

    return make_tar_gz(entries), installed_size


def collect_control(version: str, installed_size: int) -> bytes:
    entries: list[tuple[str, bytes, int, bool]] = []
    for name in ("control", "postinst", "postrm"):
        p = CTRL_SRC / name
        if not p.exists():
            continue
        raw = p.read_text(encoding="utf-8")
        if name == "control":
            raw = raw.replace("__VERSION__", version).replace("__INSTALLED_SIZE__", str(installed_size))
            mode = 0o644
        else:
            mode = 0o755
        entries.append((f"./{name}", raw.encode("utf-8"), mode, False))
    return make_tar_gz(entries)


def build(version: str) -> Path:
    data_tgz, installed_size = collect_data()
    ctrl_tgz = collect_control(version, installed_size)
    debian_bin = b"2.0\n"

    ipk_bytes = make_tar_gz([
        ("./debian-binary", debian_bin, 0o644, False),
        ("./control.tar.gz", ctrl_tgz, 0o644, False),
        ("./data.tar.gz", data_tgz, 0o644, False),
    ])

    DIST_DIR.mkdir(parents=True, exist_ok=True)
    out = DIST_DIR / f"luci-app-nikki-override_{version}_all.ipk"
    out.write_bytes(ipk_bytes)
    print(f"Built {out} ({len(ipk_bytes)} bytes, Installed-Size: {installed_size} bytes)")
    return out


if __name__ == "__main__":
    ver = sys.argv[1] if len(sys.argv) > 1 else "1.0.0-1"
    build(ver)
