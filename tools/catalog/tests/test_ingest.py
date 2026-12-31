import gzip
import json
import tempfile
import unittest
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ingest


class IngestTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.work = self.root / "works.jsonl.gz"
        with gzip.open(self.work, "wt", encoding="utf-8") as f:
            for n in range(1, 4):
                f.write(json.dumps({"id": f"https://openalex.org/W{n}", "display_name": f"Paper {n}",
                    "doi": f"https://doi.org/10.1234/TEST{n}", "publication_year": 2020,
                    "cited_by_count": 8, "referenced_works": ["https://openalex.org/W2"] if n == 1 else [],
                    "authorships": [{"author": {"display_name": "Example Scholar", "private": "do not export"}}],
                    "abstract_inverted_index": {"never": [1]}}) + "\n")
        self.meta = self.root / "meta.csv"
        self.meta.write_text('id\n"omid:br/100 doi:10.1234/test1"\n"omid:br/200 doi:10.1234/test2"\n"omid:br/300 doi:10.1234/a doi:10.1234/b"\n')
        self.edges = self.root / "index.csv"
        self.edges.write_text("citing,cited\nomid:br/100,omid:br/200\ndoi:10.1234/test2,10.1234/test3\ninvalid,invalid\n")
        self.output = self.root / "normalized.jsonl"

    def args(self, *extra):
        return ingest.parser().parse_args(["--openalex", str(self.work), "--openalex-release", "2026-10",
            "--oc-meta", str(self.meta), "--oc-index", str(self.edges), "--oc-release", "2026-07",
            "--output", str(self.output), *extra])

    def test_text_truncation_at_word_boundary(self):
        title = "A" * 399 + " follow-up"
        cleaned = ingest.clean(title, 400)
        self.assertEqual(cleaned, "A" * 399)
        self.assertEqual(ingest.clean(cleaned, 400), cleaned)

    def test_normalization_and_provenance(self):
        stats = ingest.normalize(self.args())
        events = [json.loads(line) for line in self.output.read_text().splitlines()]
        self.assertEqual(stats["work"], 3)
        self.assertEqual(stats["edge"], 3)
        self.assertEqual(stats["alias"], 2)
        self.assertEqual(stats["skipped_aliases"], 1)
        self.assertEqual(events[1]["doi"], "doi:10.1234/test1")
        self.assertEqual(events[1]["authors"], "Example Scholar")
        self.assertNotIn("abstract_inverted_index", self.output.read_text())
        self.assertNotIn("private", self.output.read_text())
        self.assertEqual(events[-1]["kind"], "end")
        with self.assertRaises(ValueError):
            ingest.normalize(self.args())

    def test_caps_and_bad_schema_leave_no_output(self):
        with self.assertRaises(ValueError):
            ingest.normalize(self.args("--max-works", "2"))
        self.assertFalse(self.output.exists())
        self.edges.write_text("wrong,cited\na,b\n")
        with self.assertRaises(ValueError):
            ingest.normalize(self.args())
        self.assertFalse(self.output.exists())

    def test_explicit_oa_edges_and_missing_references(self):
        with gzip.open(self.work, "wt") as f:
            f.write('{"id":"W1","title":"One"}\n{"id":"W2","title":"Two"}\n')
        raw = self.root / "references.csv"
        raw.write_text("citing,cited\nW1,W2\n")
        stats = ingest.normalize(self.args("--oa-edges", str(raw)))
        self.assertEqual(stats["works_without_reference_list"], 2)
        self.assertEqual(stats["edge"], 3)

    def test_identifiers(self):
        self.assertEqual(ingest.identifier("omid:br/123"), "omid:br/123")
        self.assertEqual(ingest.identifier("https://doi.org/10.1234/ABC"), "doi:10.1234/abc")
        self.assertIsNone(ingest.identifier("https://example.invalid/W2"))
        self.assertIsNone(ingest.doi_id("10.1234/a b"))
        with self.assertRaises(ValueError):
            ingest.outside(ingest.ROOT / "private.sqlite")

if __name__ == "__main__":
    unittest.main()
