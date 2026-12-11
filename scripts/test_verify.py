# SPDX-FileCopyrightText: 2026 Solarity AI LLC <https://solarityai.com>
# SPDX-License-Identifier: LicenseRef-Solarity-AI-Use
"""Tests for verify.py and check_profile_repos.py. Offline, standard library only (verify.py itself needs PyYAML and
git). Run: python -m unittest discover -s scripts -p "test_*.py"
Each test names the Test Case issue it automates (TC-<n>)."""
import os, shutil, subprocess, sys, tempfile, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from check_profile_repos import problems  # noqa: E402


def run_verify(script=os.path.join(HERE, "verify.py"), cwd=ROOT, env=None):
    return subprocess.run([sys.executable, script], cwd=cwd, env=env, capture_output=True, text=True)


def repo_copy():
    """A throwaway git checkout holding a copy of this repository's files."""
    tmp = tempfile.mkdtemp()
    dst = os.path.join(tmp, "repo")
    shutil.copytree(ROOT, dst, ignore=shutil.ignore_patterns(".git", "__pycache__"))
    subprocess.run(["git", "init", "-q", dst], check=True)
    return tmp, dst


class VerifyTest(unittest.TestCase):
    def test_tc40_passes_from_repo_root(self):
        """TC-40: verify.py passes on the repository as committed."""
        r = run_verify()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("verify: ok", r.stdout)

    def test_tc41_same_result_from_any_folder(self):
        """TC-41: run from another folder, verify.py checks the same files and passes."""
        for cwd in (HERE, tempfile.gettempdir()):
            r = run_verify(cwd=cwd)
            self.assertEqual(r.returncode, 0, f"from {cwd}: {r.stdout}{r.stderr}")

    def test_tc42_missing_pyyaml_gives_one_clear_line(self):
        """TC-42: without PyYAML, verify.py says what to install instead of a traceback."""
        fake = tempfile.mkdtemp()
        try:
            with open(os.path.join(fake, "yaml.py"), "w") as f:
                f.write("raise ImportError('no yaml')\n")
            env = dict(os.environ, PYTHONPATH=fake)
            r = run_verify(env=env)
            self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
            self.assertIn("needs PyYAML", r.stdout)
            self.assertNotIn("Traceback", r.stderr)
        finally:
            shutil.rmtree(fake)

    def test_tc42_missing_git_gives_one_clear_line(self):
        """TC-42: without git on PATH, verify.py says so instead of a traceback."""
        empty = tempfile.mkdtemp()
        try:
            env = dict(os.environ, PATH=empty)
            r = run_verify(env=env)
            self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
            self.assertIn("needs git", r.stdout)
            self.assertNotIn("Traceback", r.stderr)
        finally:
            shutil.rmtree(empty)

    def test_tc44_guide_naming_a_missing_form_fails(self):
        """TC-44: a guide that names an issue form ISSUE_TEMPLATE doesn't have fails the check."""
        tmp, dst = repo_copy()
        try:
            p = os.path.join(dst, "SUPPORT.md")
            text = open(p, encoding="utf-8").read().replace("**Bug** form", "**Bug report** form")
            open(p, "w", encoding="utf-8").write(text)
            r = run_verify(script=os.path.join(dst, "scripts", "verify.py"), cwd=tmp)
            self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
            self.assertRegex(r.stdout, r"SUPPORT\.md.*Bug report")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_tc44_every_form_the_guides_name_exists(self):
        """TC-44: the committed guides name only existing forms (no FAIL line about forms)."""
        r = run_verify()
        self.assertNotIn("issue form", r.stdout)


REPOS = [
    {"name": "widget-a", "archived": False, "fork": False},
    {"name": "widget-b-renamed", "archived": False, "fork": False},
    {"name": "old-tool", "archived": True, "fork": False},
    {"name": ".github", "archived": False, "fork": False},
    {"name": "solarity-ai.github.io", "archived": False, "fork": False},
]


class ProfileReposTest(unittest.TestCase):
    def test_tc31_missing_public_repo_is_reported(self):
        """TC-31: a public, active repo with no profile link is reported; archived and non-tool repos aren't."""
        text = "- [widget-b-renamed](https://github.com/Solarity-AI/widget-b-renamed): b\n"
        self.assertEqual(problems(text, REPOS), ["profile/README.md: no link to the public repo widget-a"])

    def test_tc32_link_to_old_name_is_reported(self):
        """TC-32: a link to a name that is no longer a public repo (a rename) is reported."""
        text = (
            "- [widget-a](https://github.com/Solarity-AI/widget-a): a\n"
            "- [widget-b](https://github.com/Solarity-AI/widget-b): b\n"
            "- [widget-b-renamed](https://github.com/Solarity-AI/widget-b-renamed): b\n"
        )
        out = problems(text, REPOS)
        self.assertEqual(len(out), 1, out)
        self.assertIn("links widget-b, which is not a current public repo", out[0])

    def test_tc31_complete_profile_passes(self):
        """TC-31: a profile linking every tool by its current name has no problems."""
        text = (
            "[a](https://github.com/Solarity-AI/widget-a) [b](https://github.com/Solarity-AI/widget-b-renamed)\n"
            "[license](https://github.com/Solarity-AI/.github/blob/main/LICENSE)\n"
        )
        self.assertEqual(problems(text, REPOS), [])


if __name__ == "__main__":
    unittest.main()
