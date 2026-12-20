from pathlib import Path
import sys
import tempfile
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from repo_guard import safe_path,validate

class RepoGuardTests(unittest.TestCase):
    def test_paths(self):
        for name in ['private/data.json','foo/.env.local','foo/key.pem','db.sqlite3','archive.tar.gz','logs/a.log','credentials.json','foo/token.json']:
            with self.subTest(name=name): self.assertFalse(safe_path(name))
        for name in ['public-dashboard/play/datasets/demo.json','docs/LITE.md','.github/workflows/pages.yml','tools/lite/tests/test_dataset.py']:
            self.assertTrue(safe_path(name))
    def test_content_and_symlink(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp)
            (root/'safe.txt').write_text('Synthetic public content')
            (root/'binary.txt').write_bytes(b'\x00')
            (root/'symlink.txt').symlink_to(root/'safe.txt')
            self.assertTrue(validate(['safe.txt'],root))
            self.assertFalse(validate(['binary.txt'],root))
            self.assertFalse(validate(['symlink.txt'],root))
if __name__=='__main__': unittest.main()
