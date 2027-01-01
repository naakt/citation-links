import json
import sqlite3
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

    def test_expanded_catalogue_keeps_the_same_playable_edition(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / 'fixture'
            fixture(root, 100)
            database = root / 'citations.sqlite'
            before = inspect(database)
            with sqlite3.connect(database) as db:
                def add_papers(first, last):
                    db.executemany("INSERT INTO papers(openalex,title,authors) VALUES(?, 'Paper', '')",
                                   ((f'W{i}',) for i in range(first, last + 1)))
                    db.execute("UPDATE metadata SET value=json_set(value, '$.works', ?) WHERE key='summary'",
                               (last,))
                    db.commit()

                add_papers(101, 125_000)
                expanded = inspect(database)
                self.assertEqual(expanded['works'], 125_000)
                for key in ('catalogVersion', 'editionPapers', 'editionEdges', 'challenges'):
                    self.assertEqual(expanded[key], before[key])
                add_papers(125_001, 125_001)
                with self.assertRaisesRegex(ValueError, 'Exceeds VPS catalogue limit'):
                    inspect(database)
