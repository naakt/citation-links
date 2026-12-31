import hashlib
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import build


class BuilderTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root=Path(self.temp.name)
        self.source=self.root/"normalized.jsonl"
        self.output=self.root/"catalog.sqlite"
        self.header={"kind":"header","schema":1,"openalex":"OA","opencitations":"OC"}
        self.works=[{"kind":"work","id":f"W{i}","title":f"Paper {i}","authors":"","year":2020,
                     "doi":f"doi:10.1234/p{i}","cited_by":i,"references":1} for i in range(1,6)]
        self.works[4]["doi"]=self.works[3]["doi"] # ambiguous DOI: reject cross-source guess
        self.aliases=[{"kind":"alias","omid":"omid:br/1","doi":"doi:10.1234/p1"},
                      {"kind":"alias","omid":"omid:br/2","doi":"doi:10.1234/p2"},
                      {"kind":"alias","omid":"omid:br/3","doi":"doi:10.1234/p3"},
                      {"kind":"alias","omid":"omid:br/3","doi":"doi:10.1234/p2"}]
        self.edges=[{"kind":"edge","from":a,"to":b,"source":s} for a,b,s in [
            ("W1","W2","openalex"),("W2","W3","openalex"),("W3","W4","openalex"),
            ("omid:br/1","omid:br/2","opencitations"),("doi:10.1234/p2","doi:10.1234/p4","opencitations"),
            ("omid:br/3","omid:br/1","opencitations"),("W999","W1","openalex")]]
    def write(self,complete=True):
        events=[self.header,*self.works,*self.aliases,*self.edges]
        if complete:
            events.append({"kind":"end","counts":{"work":len(self.works),"edge":len(self.edges),"alias":len(self.aliases)}})
        self.source.write_text("".join(json.dumps(e)+"\n" for e in events))
    def args(self):
        return build.parser().parse_args(["--input",str(self.source),"--output",str(self.output),"--seed","W1"])
    def test_exact_resolution_and_edition(self):
        self.write()
        result=build.build(self.args())
        self.assertEqual(result["works"],5)
        self.assertEqual(result["edges"],3)
        self.assertEqual(result["matched_both"],1)
        self.assertEqual(result["ambiguous_dois"],1)
        self.assertEqual(result["ambiguous_omids"],1)
        self.assertEqual(result["unresolved_or_self_candidate_edges"],3)
        with sqlite3.connect(f"{self.output.as_uri()}?mode=ro",uri=True) as db:
            self.assertEqual(db.execute("PRAGMA quick_check").fetchone(),("ok",))
            self.assertEqual(db.execute("SELECT provenance FROM edges ORDER BY citing,cited").fetchall(),[(3,),(1,),(1,)])
            version,digest,payload=db.execute("SELECT * FROM edition").fetchone()
            self.assertEqual(digest,hashlib.sha256(payload.encode()).hexdigest())
            self.assertEqual(version,"computer-"+digest[:24])
            self.assertEqual(len(json.loads(payload)["papers"]),4)
            self.assertTrue(any("edge_reverse" in str(row) for row in db.execute("EXPLAIN QUERY PLAN SELECT citing FROM edges WHERE cited=2")))
        with self.assertRaises(ValueError):
            build.build(self.args())
    def test_incomplete_or_conflicting_input_has_no_output(self):
        self.write(complete=False)
        with self.assertRaises(ValueError):
            build.build(self.args())
        self.assertFalse(self.output.exists())
        self.works.append(dict(self.works[0],title="Conflict"))
        self.write()
        with self.assertRaises(ValueError):
            build.build(self.args())
        self.assertFalse(self.output.exists())
    def test_caps(self):
        self.write()
        args=self.args()
        args.edition_papers=5001
        with self.assertRaises(ValueError):
            build.build(args)
        self.assertFalse(self.output.exists())

if __name__=="__main__":
    unittest.main()
