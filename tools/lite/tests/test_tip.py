import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "pages_tip.sh"


class PublicationTip(unittest.TestCase):
    def test_exact_stale_and_missing_ref(self):
        with tempfile.TemporaryDirectory() as work:
            def git(*args):
                return subprocess.check_output(["git", *args], cwd=work, text=True).strip()
            git("init", "-q", "-b", "main")
            git("remote", "add", "origin", ".")
            output = Path(work) / "output"
            def check(sha):
                return subprocess.run(["sh", SCRIPT], cwd=work, env=dict(os.environ,
                    GITHUB_OUTPUT=str(output), GITHUB_SHA=sha)).returncode
            self.assertNotEqual(check("0"*40), 0)
            git("-c", "user.name=CI", "-c", "user.email=ci@example.invalid",
                "commit", "-q", "--allow-empty", "-m", "fixture")
            self.assertEqual(check(git("rev-parse","HEAD")), 0)
            self.assertEqual(check("0"*40), 0)
            self.assertEqual(output.read_text().splitlines(), ["current=true", "current=false"])
