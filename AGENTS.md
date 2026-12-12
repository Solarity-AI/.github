# Solarity AI™ organization profile and default community files, by Solarity AI
Built and maintained by Solarity AI LLC (https://solarityai.com). © 2026 Solarity AI LLC. Free to use under the Solarity AI Use License (see `LICENSE`).

# Rules for AI agents

Verify: `python scripts/verify.py` (offline, from any folder, needs PyYAML and git; expect `verify: ok`). It parses the
issue forms, starter workflows and their `.properties.json`, checks relative Markdown links, checks that every
issue form a guide names in bold ("the Bug form") is one of the issue forms, and runs the Solarity AI brand check (below). External links
are checked only by CI.

Tests: `python -m unittest discover -s scripts -p "test_*.py"` (offline; expect `OK`). After editing the profile's
tool list or renaming or publishing a repo: `python scripts/check_profile_repos.py` (online, no token; expect
`profile repos: ok`). CI runs neither yet.

The Solarity-AI organisation's default community files. Every repository without its own copy uses them, so a change
here changes every such repository at once.

**Edits here change every repo's defaults at once:** treat each change as an org-wide change, not a normal repo edit.

## What lives here

- `PULL_REQUEST_TEMPLATE.md`: the default pull request template (What changed, `Fixes #`, How verified with the
  command and its result).
- `ISSUE_TEMPLATE/`: the default issue forms (`bug.yml`, `feature.yml`, `question.yml`) and `config.yml` (blank
  issues off, contact links). A repository with its own
  `.github/ISSUE_TEMPLATE/` folder uses only its own forms.
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `SUPPORT.md`: the default guides.
- `workflow-templates/`: org starter workflows offered on every repo's "New workflow" page (`node-ci.yml` calls the
  shared Node test job in `ci-platform` at `@v1`; each template needs a matching `.properties.json`).
- `.github/workflows/links.yml`: checks the links in every Markdown file on pull requests (hosted runner, public repo).
- `scripts/verify.py`: the offline check above; `scripts/test_verify.py`: its tests and the profile check's.
- `scripts/check_profile_repos.py`: the online check that `profile/README.md` links every public tool repo by its
  current name.
- `profile/README.md`: the public organisation profile page; it is public, so no private repo names, people or numbers.
  Its first lines are the logo block (`profile/solarity-sun-mark.png`, the brand kit's sun mark) and its last lines the
  Solarity AI LLC footer.
- `LICENSE` (the Solarity AI Use License), `TRADEMARKS.md`, `CITATION.cff`: this repository's legal and citation files.
- `docs/assets/social-preview.png`: the 1280×640 social preview, uploaded by hand on the repository's Settings page.

## Rules

- Keep the files generic: no repository-specific commands or paths.
- No keyboard shortcuts anywhere.
- Brand facts (company, website, motto, copyright year 2026) come from the Solarity AI attribution standard in issue
  #15; contact addresses only from `Solarity-AI/solarity-brand-and-press-kit`. Never use ®.
- `scripts/*.py` start with the 2 SPDX lines (`SPDX-FileCopyrightText`, `SPDX-License-Identifier:
  LicenseRef-Solarity-AI-Use`). Markdown, YAML, JSON and the starter workflows (copied into other repositories) get none.

## Shipping

- 1 issue per change, then a branch `feat/<issue>-<slug>` or `fix/<issue>-<slug>`.
- Commit subjects `<type>: … (#<issue>)`; the pull request says `Fixes #<issue>`.
- Squash merge.

## Work tracking

Every piece of this repo's work is a GitHub issue in this repo, and every issue lives in exactly 1 of its 2 projects; no other repo's work goes there.

- **Organization .github · Product** (private, org members only: `https://github.com/orgs/Solarity-AI/projects/86`): Epic → Feature → User Story → Task or Bug. **Organization .github · Testing** (private, org members only: `https://github.com/orgs/Solarity-AI/projects/113`): Test Plan → Test Suite → Test Case, and Test Plan → Test Run → Test Execution. Each project's README explains its fields and views.
- Type is the org issue type, and every title starts with it ("Bug - Login fails"; a job on Chariot adds it within 15 min). Priority, Severity, Effort, Start date and Target date are org issue fields; Status, Area, Worked by, Hours and Week are project fields.
- Code: `node ~/.local/bin/ai-ship.mjs` files the issue, branch and PR. Work outside the repo for this product (servers, cloud, configs) is still filed here as an issue and closed with what was done.
- Set Priority (Urgent, High, Medium, Low, Later) and a parent on every new issue; an issue with neither lands in the 📥 Inbox view.
