# SPDX-FileCopyrightText: 2026 Solarity AI LLC <https://solarityai.com>
# SPDX-License-Identifier: LicenseRef-Solarity-AI-Use
"""Online check: profile/README.md links every public, active Solarity-AI repository by its current name.

Reads the org's public repositories from the GitHub API (no token needed) and fails when a repository has no link
in the profile, or when the profile links a repository name that isn't a current public one (a renamed, deleted or
private repository). Exit 1 on any problem, 2 when the API can't be read."""
import json, os, re, sys, urllib.request

ORG = "Solarity-AI"
# Repositories that aren't tools: this one and the org's Pages site.
NOT_TOOLS = {".github", "solarity-ai.github.io"}


def linked_repos(profile_text):
    """Names of the org repositories the profile links, in first-seen order."""
    names = []
    for name in re.findall(r"https://github\.com/" + ORG + r"/([A-Za-z0-9._-]+)", profile_text):
        name = name[:-4] if name.endswith(".git") else name
        if name not in names:
            names.append(name)
    return names


def problems(profile_text, public_repos):
    """public_repos: dicts with name, archived and fork, as the GitHub API returns them."""
    current = {r["name"] for r in public_repos}
    tools = sorted(r["name"] for r in public_repos if not r.get("archived") and not r.get("fork") and r["name"] not in NOT_TOOLS)
    linked = linked_repos(profile_text)
    out = [f"profile/README.md: no link to the public repo {n}" for n in tools if n not in linked]
    out += [f"profile/README.md: links {n}, which is not a current public repo (renamed, deleted or private)" for n in linked if n not in current]
    return out


def fetch_public_repos():
    repos, page = [], 1
    while True:
        url = f"https://api.github.com/orgs/{ORG}/repos?type=public&per_page=100&page={page}"
        req = urllib.request.Request(url, headers={"Accept": "application/vnd.github+json", "User-Agent": "profile-repos-check"})
        with urllib.request.urlopen(req, timeout=30) as r:
            batch = json.load(r)
        repos += batch
        if len(batch) < 100:
            return repos
        page += 1


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    text = open(os.path.join(root, "profile", "README.md"), encoding="utf-8").read()
    try:
        repos = fetch_public_repos()
    except Exception as e:
        print(f"profile repos: can't read the public repo list ({e})")
        return 2
    bad = problems(text, repos)
    for b in bad:
        print("FAIL", b)
    print("profile repos: " + ("FAILED" if bad else f"ok ({len(repos)} public repos)"))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
