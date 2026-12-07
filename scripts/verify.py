# SPDX-FileCopyrightText: 2026 Solarity AI LLC <https://solarityai.com>
# SPDX-License-Identifier: LicenseRef-Solarity-AI-Use
"""Offline check for the org default files: YAML and JSON parse, each starter workflow has its properties file,
every relative Markdown link points at a file that exists, and the Solarity AI brand check passes. Needs PyYAML.
Exit 1 on any problem."""
import glob, json, os, re, struct, subprocess, sys

import yaml

bad = []
for f in glob.glob("ISSUE_TEMPLATE/*.yml") + glob.glob("workflow-templates/*.yml") + glob.glob(".github/workflows/*.yml"):
    try:
        yaml.safe_load(open(f, encoding="utf-8"))
    except Exception as e:
        bad.append(f"{f}: invalid YAML ({e})")
for f in glob.glob("workflow-templates/*.properties.json"):
    try:
        json.load(open(f, encoding="utf-8"))
    except Exception as e:
        bad.append(f"{f}: invalid JSON ({e})")
for f in glob.glob("workflow-templates/*.yml"):
    p = f[:-4] + ".properties.json"
    if not os.path.exists(p):
        bad.append(f"{f}: missing {p}")
for f in glob.glob("*.md") + glob.glob("profile/*.md"):
    text = open(f, encoding="utf-8").read()
    for m in re.findall(r'\]\(([^)\s]+)\)|src="([^"]+)"', text):
        url = m[0] or m[1]
        if url.startswith(("#", "mailto:", "http://", "https://")):
            continue
        if not os.path.exists(os.path.join(os.path.dirname(f), url.split("#")[0])):
            bad.append(f"{f}: {url} -> missing file")

# Solarity AI brand check (issue #15).
def read(f):
    return open(f, encoding="utf-8").read() if os.path.exists(f) else ""

lines = read("profile/README.md").splitlines()
if not any('href="https://solarityai.com"' in l and "<img" in l for l in lines[:10]) or not any(
    "by <a href=\"https://solarityai.com\">Solarity AI</a>" in l for l in lines[:10]
):
    bad.append("profile/README.md: logo block missing from the first 10 lines")
if not any("Solarity AI LLC" in l for l in lines[-10:]):
    bad.append("profile/README.md: 'Solarity AI LLC' footer missing from the last 10 lines")
if "by Solarity AI" not in (read("AGENTS.md").splitlines() or [""])[0]:
    bad.append("AGENTS.md: line 1 must contain 'by Solarity AI'")
if "Solarity AI LLC" not in read("CITATION.cff"):
    bad.append("CITATION.cff: missing or does not name Solarity AI LLC")
if not read("TRADEMARKS.md"):
    bad.append("TRADEMARKS.md: missing")
if not read("LICENSE").startswith("Solarity AI Use License\n"):
    bad.append("LICENSE: not the Solarity AI Use License")
for f in glob.glob("scripts/*.py"):
    top = "\n".join(read(f).splitlines()[:3])
    if "SPDX-FileCopyrightText: 2026 Solarity AI LLC" not in top or "SPDX-License-Identifier: LicenseRef-Solarity-AI-Use" not in top:
        bad.append(f"{f}: SPDX header missing")
try:
    head = open("docs/assets/social-preview.png", "rb").read(24)
    if head[:8] != b"\x89PNG\r\n\x1a\n" or struct.unpack(">II", head[16:24]) != (1280, 640):
        bad.append("docs/assets/social-preview.png: not a 1280x640 PNG")
except OSError:
    bad.append("docs/assets/social-preview.png: missing")
mark = "Solarity AI" + "\u00ae"
for f in subprocess.run(["git", "ls-files"], capture_output=True, text=True).stdout.splitlines():
    if f.endswith((".md", ".yml", ".yaml", ".json", ".cff", ".py")) or f == "LICENSE":
        if mark in read(f):
            bad.append(f"{f}: uses the registered mark sign; Solarity AI is a trademark (TM), not registered")
for b in bad:
    print("FAIL", b)
print("verify: " + ("FAILED" if bad else "ok"))
sys.exit(1 if bad else 0)
