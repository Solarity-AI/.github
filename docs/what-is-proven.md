# What is proven

Each claim of this repository and of the organization profile, with its proof. "Verify" is the 1-command start in the [README](../README.md).

| Claim | Proof | State |
| --- | --- | --- |
| Repositories without their own copy use these community files | [GitHub's documentation](https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/creating-a-default-community-health-file) of the `.github` repository | proven |
| The issue forms and starter workflows are valid, and links between the files work | Verify: `scripts/verify.py`, run by the [Verify](https://github.com/Solarity-AI/.github/actions/workflows/verify.yml) workflow on each pull request that changes 1 of them | proven |
| The check itself finds a mistake when there is 1 | `scripts/test_verify.py`, run with `python -m unittest discover -s scripts -p "test_*.py"` | proven |
| Every link in the Markdown files answers | The [Link check](https://github.com/Solarity-AI/.github/actions/workflows/links.yml) workflow, on each pull request that changes 1 | proven |
| Each tool on the profile links a current public repository | `scripts/check_profile_repos.py` reports no wrong name (run on 2026-12-22) | proven |
| The profile's stats card shows this organization's public GitHub numbers on the date printed on it | GitHub's API for the [organization](https://api.github.com/orgs/Solarity-AI) and its [public repositories](https://api.github.com/orgs/Solarity-AI/repos) gave the same stars, followers, repositories, releases and main languages (read on 2026-12-23) | proven |

## Not proven yet

| Claim | What is missing | State |
| --- | --- | --- |
| The profile lists every public repository | The same script names 14 that are not listed (run on 2026-12-22) | not proven |
| What each free tool does | The tool's own repository lists its claims and proofs in `docs/what-is-proven.md`, where that page exists | not proven |
| What the apps and the early access products do | Their own pages describe them; nothing in this repository tests them | not proven |
| "Always Better." and "Building for human potential." | They are slogans, not measurements | not proven |
