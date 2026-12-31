import json
import tempfile
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from qa_fixture import fixture
from release_manifest import inspect,sha_file

class ManifestTest(unittest.TestCase):
    def test_exact_hash_version_and_sidecar(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp)/'fixture'
            fixture(root,100)
            database=root/'citations.sqlite'
            result=inspect(database)
            self.assertTrue(result['synthetic'])
            self.assertEqual(result['works'],100)
            self.assertEqual(result['sha256'],sha_file(database))
            self.assertRegex(result['catalogVersion'],r'^computer-[a-f0-9]{24}$')
            self.assertLessEqual(result['editionPapers'],5000)
            Path(str(database)+'-wal').touch()
            with self.assertRaises(ValueError): inspect(database)
