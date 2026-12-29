#!/usr/bin/env python3
"""Writes update-desktop.json, which tells the apps on computers about a new version.

    python3 desktop/package/update.py DIST VERSION
"""
import datetime
import hashlib
import json
import pathlib
import sys

dist, version = pathlib.Path(sys.argv[1]), sys.argv[2]
about = json.loads(pathlib.Path(__file__).with_name("release.json").read_text(encoding="utf-8"))
if about["version"] != version:
    sys.exit(f"release.json describes {about['version']}, not {version}")
# The names on the left are those that src/update.rs asks for.
NAMES = {
    "windows": "IngUn-Photos-Setup-x64.exe",
    "windows-portable": "IngUn-Photos-Portable-x64.zip",
    "macos": "IngUn-Photos-macOS-universal.dmg",
}
for arch in ("x64", "arm64"):
    NAMES |= {f"linux-{kind}-{arch}": f"IngUn-Photos-Linux-{arch}.{end}" for kind, end in (("deb", "deb"), ("rpm", "rpm"), ("tar", "tar.gz"))}
files = {}
for kind, name in NAMES.items():
    path = dist / name
    if not path.exists():
        sys.exit(f"{name} is missing")
    data = path.read_bytes()
    files[kind] = {"name": name, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()}
about |= {"date": datetime.date.today().isoformat(), "files": files}
(dist / "update-desktop.json").write_text(json.dumps(about, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"{len(files)} files for {version}")
