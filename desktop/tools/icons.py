#!/usr/bin/env python3
"""Collects the icons the page uses from an unpacked lucide-static package: tools/icons.py FOLDER/package"""
import json
import pathlib
import re
import sys

UI = pathlib.Path(__file__).resolve().parent.parent / "ui"
folder = pathlib.Path(sys.argv[1]) / "icons"
icons = {}
for f in (UI / "js").glob("*.js"):
    if f.name == "icons.js":
        continue
    # Every short text that is also the name of an icon. A few too many cost nothing.
    for name in re.findall(r"'([a-z0-9]+(?:-[a-z0-9]+)*)'", f.read_text(encoding="utf-8")):
        if (folder / f"{name}.svg").exists():
            body = re.search(r"<svg[^>]*>(.*)</svg>", (folder / f"{name}.svg").read_text(), re.S)[1]
            icons[name] = re.sub(r"\s+", " ", body).replace("> <", "><").strip()
icons = dict(sorted(icons.items()))
text = "// Icons of Lucide (https://lucide.dev), ISC licence, see licenses.txt. Made by tools/icons.py.\nexport default " + json.dumps(icons, indent=0) + "\n"
(UI / "js/icons.js").write_text(text)
print(len(icons), "icons")
