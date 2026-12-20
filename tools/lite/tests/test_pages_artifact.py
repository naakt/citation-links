import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pages_artifact import exact_artifact


class ArtifactTests(unittest.TestCase):
    def test_exact_attempt_only(self):
        expected = {"id": 456, "name": "github-pages-123-2", "expired": False, "size_in_bytes": 100}
        old = {**expected, "id": 345, "name": "github-pages-123-1"}
        self.assertTrue(exact_artifact({"artifacts": [old, expected]}, expected["name"], 456))
        for artifacts in ([], [old], [expected, expected], [{**expected, "id": 457}],
                          [{**expected, "expired": True}], [{**expected, "size_in_bytes": 0}]):
            self.assertFalse(exact_artifact({"artifacts": artifacts}, expected["name"], 456))

    def test_malformed_data_fails_closed(self):
        for document in (None, {}, {"artifacts": None}, {"artifacts": [None]}):
            self.assertFalse(exact_artifact(document, "github-pages-123-2", 456))
        self.assertFalse(exact_artifact({}, "github-pages-123-2", True))


if __name__ == "__main__":
    unittest.main()
