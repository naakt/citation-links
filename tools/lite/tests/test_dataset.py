import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import dataset as d


class DatasetTest(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        self.db=self.root/'private.db'
        with sqlite3.connect(self.db) as c:
            c.executescript("""
              CREATE TABLE papers(id TEXT PRIMARY KEY,title TEXT,authors TEXT,year INTEGER,doi TEXT,source TEXT);
              CREATE TABLE paper_abstracts(paper_id TEXT,excerpt TEXT,source TEXT);
              CREATE TABLE edges(a TEXT,b TEXT); CREATE TABLE arxiv_edges(a TEXT,b TEXT,origin TEXT);
              CREATE TABLE sessions(token TEXT); INSERT INTO sessions VALUES('PRIVATE_SESSION_SECRET');
              CREATE TABLE users(password_hash TEXT); INSERT INTO users VALUES('PRIVATE_PASSWORD_HASH');
            """)
            for i in range(1,7):
                c.execute('INSERT INTO papers VALUES(?,?,?,?,?,?)',(f'W{i}',f'Paper {i}','Author',2020,'https://doi.org/10.1234/abc' if i==1 else None,'openalex'))
            for i in range(1,5):
                c.execute('INSERT INTO papers VALUES(?,?,?,?,?,?)',(f'ARXIV:2401.0000{i}',f'ArXiv {i}','Author',2024,None,'arxiv'))
            c.execute("INSERT INTO papers VALUES('DEMO_0','Fictional','Demo',2020,NULL,'demo')")
            c.executemany('INSERT INTO edges VALUES(?,?)',[(f'W{i}',f'W{i+1}') for i in range(1,5)]+[('W1','DEMO_0'),('W6','W6')])
            c.executemany('INSERT INTO arxiv_edges VALUES(?,?,?)',[(f'ARXIV:2401.0000{i}',f'ARXIV:2401.0000{i+1}','test') for i in range(1,4)])
            c.execute("INSERT INTO paper_abstracts VALUES('W1','Optional rights reviewed abstract.','OpenAlex')")
        self.play=self.root/'play'
    def tearDown(self):
        self.temp.cleanup()
    def test_explicit_corpus_and_privacy(self):
        g=d.from_db(self.db,'computer','W1',5,4,50,12)
        self.assertEqual(len(g['papers']),5)
        self.assertEqual(len(g['edges']),4)
        self.assertTrue(all(p['id'].startswith('W') and p['excerpt'] is None for p in g['papers']))
        self.assertEqual(g['papers'][0]['url'],'https://doi.org/10.1234/abc')
        self.assertNotIn('PRIVATE_',json.dumps(g))
        d.validate_graph(g)
        a=d.from_db(self.db,'arxiv','ARXIV:2401.00001',4,3,20,10)
        self.assertTrue(all(p['id'].startswith('ARXIV:') for p in a['papers']))
        d.validate_graph(a)
    def test_abstracts_opt_in_only_and_read_only(self):
        before=self.db.read_bytes()
        g=d.from_db(self.db,'computer','W1',5,4,50,12,True)
        self.assertEqual(g['papers'][0]['excerpt'],'Optional rights reviewed abstract.')
        self.assertEqual(g['papers'][0]['excerptKind'],'abstract')
        self.assertEqual(self.db.read_bytes(),before)
    def test_reject_invalid_or_tampered_graph(self):
        g=d.from_db(self.db,'computer','W1',5,4,50,12)
        g['challenges'][0]['minHops']+=1
        with self.assertRaises(ValueError):d.validate_graph(g)
        g=d.from_db(self.db,'computer','W1',5,4,50,12)
        g['papers'][0]['sessionToken']='secret'
        with self.assertRaises(ValueError):d.validate_graph(g)
    def test_publish_versions_keep_old_and_detect_tamper(self):
        g=d.from_db(self.db,'computer','W1',5,4,50,12)
        first=d.publish(g,self.play);same=d.publish(g,self.play)
        self.assertEqual(first['id'],same['id'])
        g['title']='New release'
        second=d.publish(g,self.play)
        self.assertNotEqual(first['id'],second['id'])
        self.assertEqual(len(d.validate_site(self.play)['datasets']),2)
        self.assertTrue((self.play/first['file']).exists())
        d.publish(g,self.play,keep_versions=1)
        self.assertFalse((self.play/first['file']).exists())
        (self.play/second['file']).write_text('tamper')
        with self.assertRaises(ValueError):d.validate_site(self.play)
    def test_seed_and_caps(self):
        with self.assertRaises(ValueError):d.from_db(self.db,'computer','ARXIV:2401.00001')
        with self.assertRaises(ValueError):d.from_db(self.db,'computer','W6')
        g=d.from_db(self.db,'computer','W1',100,2,20,5)
        self.assertEqual(len(g['papers']),3)
        self.assertEqual(len(g['edges']),2)
    def test_batched_metadata_deterministic_read_only(self):
        with sqlite3.connect(self.db) as conn:
            for i in range(7,267):
                conn.execute('INSERT INTO papers VALUES(?,?,?,?,?,?)',(f'W{i}',f'Paper {i}','Author',2020,None,'openalex'))
                conn.execute('INSERT INTO edges VALUES(?,?)',(f'W{i-1}',f'W{i}'))
            conn.execute('INSERT INTO edges VALUES(?,?)',('W5','W6'))
            conn.execute('INSERT INTO paper_abstracts VALUES(?,?,?)',('W7','Synthetic public abstract','Reviewed source'))
        connect=sqlite3.connect
        statements=[]
        def traced(*args,**kwargs):
            conn=connect(*args,**kwargs);conn.set_trace_callback(statements.append);return conn
        before=self.db.read_bytes()
        with patch.object(d.sqlite3,'connect',traced):
            graph=d.from_db(self.db,'computer','W1',260,1000,20,20,True)
        d.validate_graph(graph)
        self.assertEqual(len(graph['papers']),260)
        self.assertEqual(len([s for s in statements if s.startswith('SELECT id,title,authors,year,doi')]),3)
        self.assertEqual(len([s for s in statements if s.startswith('SELECT paper_id,excerpt,source FROM')]),3)
        self.assertEqual(self.db.read_bytes(),before)
        self.assertEqual(graph,d.from_db(self.db,'computer','W1',260,1000,20,20,True))
    def test_bundled_snapshots(self):
        d.starter(self.play)
        manifest=d.validate_site(self.play)
        self.assertEqual(len(manifest['datasets']),3)
        self.assertEqual({e['corpus'] for e in manifest['datasets']},{'arxiv','demo'})
        old=next(e for e in manifest['datasets'] if e['corpus']=='arxiv' and not e['active'])
        new=next(e for e in manifest['datasets'] if e['corpus']=='arxiv' and e['active'])
        demo=next(e for e in manifest['datasets'] if e['corpus']=='demo')
        # Shared old challenge links and the practice tutorial remain byte-for-byte compatible.
        self.assertEqual(old['id'],'arxiv-9b1cb583b264c6b4295c7c42')
        self.assertEqual(demo['id'],'demo-e9d087e5016b81e68d1943b7')
        self.assertTrue(demo['active'])
        first=json.loads((self.play/old['file']).read_bytes())
        expanded=json.loads((self.play/new['file']).read_bytes())
        self.assertEqual((new['paperCount'],new['edgeCount'],new['challengeCount']),(121,155,500))
        original={p['id']:p for p in first['papers']}
        actual={p['id']:p for p in expanded['papers']}
        self.assertEqual({k:actual[k] for k in original},original)
        self.assertTrue(set(map(tuple,first['edges']))<=set(map(tuple,expanded['edges'])))
        added=set(actual)-set(original)
        self.assertEqual(len(added),100)
        source=json.loads((Path(d.__file__).parent/'starter_arxiv_expansion.json').read_text())
        self.assertEqual({k:len(v) for k,v in source['fields'].items()},
                         {'biology':34,'neuroscience':33,'mathematics':33})
        self.assertEqual(added,{'ARXIV:'+p[0] for rows in source['fields'].values() for p in rows})
        self.assertTrue(all(actual[k]['excerpt'] is None for k in added))
        evidenced={('ARXIV:'+b['paper'],'ARXIV:'+c) for b in source['bibliographies'] for c in b['cites']}
        self.assertEqual(set(map(tuple,expanded['edges']))-set(map(tuple,first['edges'])),evidenced)
        self.assertEqual({c[k] for c in expanded['challenges'] for k in ('start','target')},set(actual))
        self.assertEqual({c['direction'] for c in expanded['challenges']},{'both','references'})
        self.assertEqual({c['minHops'] for c in expanded['challenges']},{2,3,4})
        d.starter(self.play)
        self.assertEqual(d.validate_site(self.play),manifest)
if __name__=='__main__':unittest.main()
