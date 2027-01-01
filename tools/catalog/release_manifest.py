"""Offline-only catalogue release manifest and verification. Never run bulk SQL on the VPS."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sqlite3

from ingest import outside
from build import MAX_DB, MAX_PAYLOAD, SCHEMA

def sha_file(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()

def inspect(path):
    if Path(path).is_symlink(): raise ValueError("Catalogue symlinks are not allowed")
    path = outside(path)
    if not path.is_file() or path.is_symlink() or not 0 < path.stat().st_size <= MAX_DB:
        raise ValueError('Invalid standalone catalogue')
    if any(Path(str(path)+suffix).exists() for suffix in ('-wal','-shm','-journal')):
        raise ValueError('Catalogue must be standalone')
    with sqlite3.connect(path.as_uri()+'?mode=ro', uri=True) as db:
        db.execute('PRAGMA query_only=ON')
        if db.execute('PRAGMA user_version').fetchone() != (SCHEMA,) or db.execute('PRAGMA quick_check').fetchall() != [('ok',)] or db.execute('PRAGMA foreign_key_check').fetchone():
            raise ValueError('Catalogue schema/integrity failure')
        rows = db.execute('SELECT version,sha256,length(CAST(payload AS BLOB)) FROM edition LIMIT 2').fetchall()
        if len(rows) != 1 or not 0 < rows[0][2] <= MAX_PAYLOAD:
            raise ValueError('Invalid bounded edition')
        version,digest,_ = rows[0]
        payload = db.execute('SELECT payload FROM edition').fetchone()[0]
        if hashlib.sha256(payload.encode()).hexdigest() != digest or version != 'computer-'+digest[:24]:
            raise ValueError('Edition digest mismatch')
        graph = json.loads(payload)
        summary = json.loads(db.execute("SELECT value FROM metadata WHERE key='summary'").fetchone()[0])
        sources = json.loads(db.execute("SELECT value FROM metadata WHERE key='sources'").fetchone()[0])
        works = db.execute('SELECT count(*) FROM papers').fetchone()[0]
        edges = db.execute('SELECT count(*) FROM edges').fetchone()[0]
        if not (0 < works <= 125_000 and 0 < edges <= 1_000_000):
            raise ValueError('Exceeds VPS catalogue limit of 125,000 works or 1,000,000 citations')
        if not (0 < summary['edition_papers'] <= 5000 and 0 < summary['edition_edges'] <= 35000 and 0 < summary['challenges'] <= 500):
            raise ValueError('Edition exceeds rollout limits')
        if (len(graph['papers']),len(graph['edges']),len(graph['challenges'])) != (summary['edition_papers'],summary['edition_edges'],summary['challenges']):
            raise ValueError('Edition summary mismatch')
    return {'schema':1,'catalogVersion':version,'sha256':sha_file(path),'bytes':path.stat().st_size,
            'works':works,'edges':edges,'editionPapers':summary['edition_papers'],
            'editionEdges':summary['edition_edges'],'challenges':summary['challenges'],
            'sources':sources,'synthetic':any('SYNTHETIC' in str(v).upper() for v in sources.values())}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('action',choices=['create','verify']);p.add_argument('database');p.add_argument('manifest')
    p.add_argument('--allow-synthetic', action='store_true',help='Only for disposable fixtures, never production')
    args=p.parse_args()
    path=outside(args.manifest)
    actual=inspect(args.database)
    if actual['synthetic'] and not args.allow_synthetic:
        raise ValueError('Synthetic QA edition is not production data')
    if args.action=='create':
        with path.open('x',encoding='utf-8') as f:
            os.chmod(path,0o600)
            json.dump(actual,f,sort_keys=True,indent=2);f.write('\n')
    elif json.loads(path.read_text(encoding='utf-8'))!=actual:
        raise ValueError('Release manifest mismatch')
    print(json.dumps(actual,sort_keys=True))
if __name__=='__main__':
    try: main()
    except (OSError,ValueError,KeyError,TypeError,sqlite3.Error) as e:
        raise SystemExit('Catalogue release validation failed: '+str(e))
