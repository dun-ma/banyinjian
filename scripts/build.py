#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
"""Assemble the static site using only Python's standard library."""
import argparse
import hashlib
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT if (ROOT / "index.html").is_file() else ROOT / "dist"
FILES = ("index.html", "source.html", "style.css", "app.js", "preview.js",
         "process.js", "icon.png", "turntable.webp")
AUDIO = ("rubberband.js", "rubberband.wasm", "mp3-encoder.js", "mp3.wasm")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="new output directory")
    parser.add_argument("--audio-dir", type=Path, help="use four locally rebuilt audio files")
    parser.add_argument("--verify-release", action="store_true", help="check all published assets")
    args = parser.parse_args()
    files = {name: WEB / name for name in FILES}
    files.update({p.relative_to(WEB).as_posix(): p for p in (WEB / "vendor").rglob("*") if p.is_file()})
    if args.audio_dir:
        files.update({"vendor/" + name: args.audio_dir / name for name in AUDIO})
    if args.verify_release:
        expected = {}
        for line in (ROOT / "SHA256SUMS").read_text().splitlines():
            digest, name = line.split("  ", 1)
            expected[name] = digest
        if files.keys() != expected.keys():
            raise SystemExit("Published file list differs from SHA256SUMS")
        for name, path in files.items():
            if hashlib.sha256(path.read_bytes()).hexdigest() != expected[name]:
                raise SystemExit("Checksum mismatch: " + name)
    dest = args.output.resolve()
    if dest == WEB or (WEB / "vendor").resolve() in (dest, *dest.parents):
        parser.error("choose an output directory outside the source assets")
    dest.mkdir(parents=True, exist_ok=False)
    for name, path in sorted(files.items()):
        target = dest / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, target)
    print(f"Built {len(files)} files in {dest}")


if __name__ == "__main__":
    main()
