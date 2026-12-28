#!/usr/bin/env python3
"""Writes ui/licenses.txt, which the app shows: what it is made with, and on what terms.

    python3 tools/licenses.py ENGINE_SOURCES LUCIDE

ENGINE_SOURCES is the folder `src` that engine/build.sh fetches, LUCIDE is the unpacked npm package lucide-static.
"""
import json
import pathlib
import re
import subprocess
import sys

here = pathlib.Path(__file__).resolve().parent.parent
engine, lucide = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
TARGETS = ["x86_64-pc-windows-msvc", "x86_64-apple-darwin", "aarch64-apple-darwin", "x86_64-unknown-linux-gnu", "aarch64-unknown-linux-gnu"]
RULE = "\n\n" + "=" * 78 + "\n"


def crates():
    """What becomes part of the program on any system, without what only builds it."""
    found = {}
    for target in TARGETS:
        about = json.loads(subprocess.run(["cargo", "metadata", "--locked", "--format-version", "1", "--filter-platform", target], cwd=here, capture_output=True, check=True).stdout)
        packages = {p["id"]: p for p in about["packages"]}
        nodes = {n["id"]: n for n in about["resolve"]["nodes"]}
        wait = [about["resolve"]["root"]]
        seen = set(wait)
        while wait:
            for dep in nodes[wait.pop()]["deps"]:
                if any(k["kind"] is None for k in dep["dep_kinds"]) and dep["pkg"] not in seen:
                    seen.add(dep["pkg"])
                    wait.append(dep["pkg"])
                    p = packages[dep["pkg"]]
                    found[p["name"], p["version"]] = p
    return [found[k] for k in sorted(found)]


def text(path):
    return path.read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n").replace("\f", "").strip()


parts = ["""IngUn Photos is made with the work of many people. Their terms follow.

THE VIDEO ENGINE
The program ffmpeg that comes with IngUn Photos is a work of its own under the GNU General Public License, version 2
or later. It contains FFmpeg (ffmpeg.org), x264 (videolan.org), dav1d (videolan.org) and zlib (zlib.net). IngUn Photos
starts it as a separate program. You may replace it with your own build.
Its complete source code, unchanged, at the exact versions used, and the script that builds it are listed here:
https://github.com/erkawit/ingun-photo/blob/main/desktop/engine/build.sh

THE PICTURES IN THE BUTTONS
Lucide (lucide.dev), ISC License.

THE FONTS
SIL Open Font License 1.1: Anuphan, Kanit, Sarabun, Mali, Itim, Sriracha, Charm, Chonburi and Pattaya."""]
texts = {}
lines = []
for p in crates():
    lines.append(f"{p['name']} {p['version']}: {p['license'] or 'see below'}")
    folder = pathlib.Path(p["manifest_path"]).parent
    files = sorted(f for f in folder.iterdir() if f.is_file() and re.match(r"(?i)(licen[sc]e|copying|copyright|notice|unlicense)", f.name))
    # The Apache License is the same for all of them, so its text comes once.
    for f in files:
        body = text(f)
        key = "apache" if "Apache License" in body[:400] and len(body) > 8000 else re.sub(r"\s+", " ", body)
        texts.setdefault(key, (body, []))[1].append(p["name"])
parts.append("LIBRARIES IN THE PROGRAM\n" + "\n".join(lines))
parts.append("Lucide\n\n" + text(lucide / "LICENSE"))
parts.append("Fonts\n\n" + text(here / "ui/fonts/OFL.txt"))
parts.append("FFmpeg and x264: GNU General Public License, version 2\n\n" + text(engine / "ffmpeg/COPYING.GPLv2"))
parts.append("dav1d\n\n" + text(engine / "dav1d/COPYING"))
parts.append("zlib\n\n" + text(engine / "zlib/LICENSE"))
for body, names in texts.values():
    parts.append(", ".join(dict.fromkeys(names)) + "\n\n" + body)
out = here / "ui/licenses.txt"
out.write_text(RULE.join(parts) + "\n", encoding="utf-8")
print(f"{len(lines)} libraries, {out.stat().st_size // 1024} KB")
