#!/usr/bin/env python3
"""Build and validate public, versioned Research Race Lite snapshots. No network access."""
import argparse
from collections import deque
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import random
import re
import sqlite3
import tempfile
from public_text import public_text

ROOT = Path(__file__).resolve().parents[2]
PLAY = ROOT / 'public-dashboard' / 'play'
MAX_PAPERS, MAX_EDGES, MAX_CHALLENGES = 10000, 100000, 500
MAX_FILE = 10 * 1024 * 1024
MAX_TOTAL = 50 * 1024 * 1024
CORPORA = {'computer': ('openalex', 'edges'), 'arxiv': ('arxiv', 'arxiv_edges'), 'demo': ('demo', 'edges')}
ID_PATTERNS = {
    'computer': re.compile(r'W[0-9]+'),
    'arxiv': re.compile(r'ARXIV:(?:[0-9]{4}\.[0-9]{4,5}|[a-z-]+(?:\.[a-z-]+)?/[0-9]{7})', re.I),
    'demo': re.compile(r'DEMO_[0-9]+'),
}
DOI = re.compile(r'10\.[0-9]{4,9}/[A-Za-z0-9._;()/:+\-]+', re.I)
VERSION = re.compile(r'(computer|arxiv|demo)-[0-9a-f]{24}')
PAPER_KEYS = {'id','title','authors','year','url','excerpt','excerptKind','excerptSource'}
GRAPH_KEYS = {'schemaVersion','corpus','title','sourceNote','papers','edges','challenges'}
ENTRY_KEYS = {'id','corpus','title','file','sha256','bytes','paperCount','edgeCount','challengeCount','active'}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def clean(value, cap):
    if value is None:
        return ''
    require(isinstance(value, str), 'Expected text')
    return ' '.join(value.split())[:cap]


def valid_id(corpus, value):
    return isinstance(value, str) and len(value)<=100 and bool(ID_PATTERNS[corpus].fullmatch(value))


def valid_doi(value):
    return (isinstance(value,str) and len(value)<=240 and bool(DOI.fullmatch(value))
            and not any(part in ('.','..') for part in value.split('/')))


def lookup_url(corpus, paper_id, doi=None):
    if corpus == 'demo':
        return None
    if isinstance(doi, str):
        d = re.sub(r'^https?://(?:dx\.)?doi\.org/|^doi:\s*', '', doi.strip(), flags=re.I)
        if valid_doi(d):
            return 'https://doi.org/' + d
    if corpus=='arxiv':
        return 'https://arxiv.org/abs/' + paper_id[6:]
    return 'https://openalex.org/' + paper_id


def normalized_paper(corpus, pid, title, authors='',year=None,doi=None,excerpt=None,kind=None,source=None):
    require(valid_id(corpus,pid), 'Invalid paper identifier')
    title=clean(title,400)
    require(title, 'Missing paper title')
    excerpt=clean(excerpt,480) or None
    return {'id':pid,'title':title,'authors':clean(authors,300),'year':year if type(year) is int and 1000<=year<=2100 else None,
            'url':lookup_url(corpus,pid,doi), 'excerpt':excerpt,
            'excerptKind':kind if excerpt else None,'excerptSource':clean(source,100) if excerpt else None}


def encode(data):
    return (json.dumps(data,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False)+'\n').encode()


def adjacency(papers,edges):
    out={p['id']:set() for p in papers}
    both={pid:set() for pid in out}
    for a,b in edges:
        out[a].add(b); both[a].add(b); both[b].add(a)
    return {'both':{k:sorted(v) for k,v in both.items()},'references':{k:sorted(v) for k,v in out.items()}}


def distances(adj,start,limit=None):
    d={start:0}; q=deque([start])
    while q:
        u=q.popleft()
        if limit is not None and d[u]>=limit:
            continue
        for v in adj[u]:
            if v not in d:
                d[v]=d[u]+1; q.append(v)
    return d


def challenge_id(start,target,direction):
    return 'c-'+hashlib.sha256(encode([start,target,direction])).hexdigest()[:20]


def challenge(start,target,direction,hops):
    return {'id':challenge_id(start,target,direction),'start':start,'target':target,'direction':direction,'minHops':hops}


def generate_challenges(papers,edges,count=500,min_hops=2,max_hops=6):
    require(1<=count<=MAX_CHALLENGES and 2<=min_hops<=max_hops<=8,'Invalid challenge limits')
    graphs=adjacency(papers,edges); ids=sorted(graphs['both'])
    rng=random.Random(74101); rng.shuffle(ids)
    # Bound BFS runs on a small VPS, alternate directions, deterministic samples.
    pools={'both':[], 'references':[]}
    for start in ids[:96]:
        for direction in pools:
            d=distances(graphs[direction],start,max_hops)
            targets=sorted(v for v,n in d.items() if min_hops<=n<=max_hops)
            rng.shuffle(targets)
            for target in targets[:max(8,(count+15)//16)]:
                pools[direction].append(challenge(start,target,direction,d[target]))
    for pool in pools.values():
        rng.shuffle(pool)
    result=[]
    while len(result)<count and any(pools.values()):
        for direction in ['both','references']:
            if pools[direction] and len(result)<count:
                result.append(pools[direction].pop())
    require(result,'No solvable challenges with requested hop limits; choose another seed or larger slice')
    return result


def make_graph(corpus,title,note,papers,edges,count=500):
    papers=sorted(papers,key=lambda p:p['id'])
    edges=[list(e) for e in sorted(set(tuple(e) for e in edges))]
    return {'schemaVersion':1,'corpus':corpus,'title':title,'sourceNote':note,'papers':papers,'edges':edges,
            'challenges':generate_challenges(papers,edges,count)}


def validate_graph(g):
    require(isinstance(g,dict) and set(g)==GRAPH_KEYS and type(g['schemaVersion']) is int and g['schemaVersion']==1,'Invalid graph schema')
    corpus=g['corpus']; require(isinstance(corpus,str) and corpus in CORPORA,'Unknown corpus')
    require(public_text(g['title'],1,100),'Bad dataset title')
    require(public_text(g['sourceNote'],1,500),'Bad source note')
    ps,es,cs=g['papers'],g['edges'],g['challenges']
    require(isinstance(ps,list) and 3<=len(ps)<=MAX_PAPERS,'Paper count outside limits')
    require(isinstance(es,list) and 2<=len(es)<=MAX_EDGES,'Edge count outside limits')
    require(isinstance(cs,list) and 1<=len(cs)<=MAX_CHALLENGES,'Challenge count outside limits')
    ids=set()
    for p in ps:
        require(isinstance(p,dict) and set(p)==PAPER_KEYS,'Unexpected paper fields')
        pid=p['id']; require(valid_id(corpus,pid) and pid not in ids,'Invalid or duplicate paper id'); ids.add(pid)
        require(public_text(p['title'],1,400) and public_text(p['authors'],0,300),'Invalid paper metadata')
        require(p['year'] is None or type(p['year']) is int and 1000<=p['year']<=2100,'Invalid year')
        url=p['url']
        if corpus=='demo':
            require(url is None,'Fictional DOI link forbidden')
        else:
            require(isinstance(url,str) and (url==lookup_url(corpus,pid) or url.startswith('https://doi.org/') and len(url)<=256 and valid_doi(url[16:]) and public_text(url,1,256)), 'Invalid paper link')
        if p['excerpt'] is None:
            require(p['excerptKind'] is None and p['excerptSource'] is None,'Invalid missing excerpt')
        else:
            require(public_text(p['excerpt'],1,480) and public_text(p['excerptSource'],1,100),'Invalid excerpt')
            require(p['excerptKind'] in (['practice'] if corpus=='demo' else ['summary','abstract']),'Invalid excerpt provenance')
    edges=set()
    for e in es:
        require(isinstance(e,list) and len(e)==2 and all(isinstance(x,str) and x in ids for x in e) and e[0]!=e[1],'Invalid citation edge')
        require(tuple(e) not in edges,'Duplicate edge'); edges.add(tuple(e))
    adj=adjacency(ps,es)
    require(len(distances(adj['both'],ps[0]['id']))==len(ps),'Graph must be weakly connected')
    seen=set()
    # Group by BFS source/direction to avoid repeated traversal.
    for c in cs:
        require(isinstance(c,dict) and set(c)=={'id','start','target','direction','minHops'},'Unexpected challenge fields')
        require(c['start'] in ids and c['target'] in ids and c['start']!=c['target'] and c['direction'] in adj,'Bad challenge participants')
        require(c['id']==challenge_id(c['start'],c['target'],c['direction']) and c['id'] not in seen,'Bad challenge id')
        require(type(c['minHops']) is int and 2<=c['minHops']<=8,'Bad minimum hops'); seen.add(c['id'])
    groups={}
    for c in cs:
        groups.setdefault((c['direction'],c['start']),[]).append(c)
    for (direction,start),group in groups.items():
        d=distances(adj[direction],start,max(c['minHops'] for c in group))
        require(all(d.get(c['target'])==c['minHops'] for c in group),'Challenge shortest path mismatch')
    return g


def from_db(path,corpus,seed=None,max_papers=5000,max_edges=35000,max_neighbors=250,count=500,include_abstracts=False):
    require(corpus in ['computer','arxiv'],'Real export requires computer or arxiv corpus')
    require(3<=max_papers<=MAX_PAPERS and 2<=max_edges<=MAX_EDGES and 1<=max_neighbors<=1000,'Export limits out of range')
    require(path.is_file(),'Database file not found')
    source,table=CORPORA[corpus]  # fixed table name, never interpolated from input
    with sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True) as db:
        db.execute('PRAGMA query_only=ON');db.execute('BEGIN')
        if seed:
            require(valid_id(corpus,seed),'Invalid seed')
            require(db.execute('SELECT 1 FROM papers WHERE id=? AND source=?',(seed,source)).fetchone(),'Seed not present in corpus')
        else:
            row=db.execute(f'SELECT p.id FROM papers p WHERE p.source=? AND EXISTS(SELECT 1 FROM {table} e JOIN papers q ON q.id=e.b WHERE e.a=p.id AND q.source=? AND e.b<>p.id) ORDER BY p.id LIMIT 1',(source,source)).fetchone()
            require(row,'No connected real papers');seed=row[0]
        require(valid_id(corpus,seed),'Database contains malformed seed')
        @lru_cache(maxsize=64)
        def neighbors(pid):
            result=[]
            for query in (
              f'SELECT e.a,e.b FROM {table} e JOIN papers p ON p.id=e.b WHERE e.a=? AND p.source=? ORDER BY e.b LIMIT ?',
              f'SELECT e.a,e.b FROM {table} e JOIN papers p ON p.id=e.a WHERE e.b=? AND p.source=? ORDER BY e.a LIMIT ?'):
                result.extend(db.execute(query,(pid,source,max_neighbors)))
            return tuple(result)
        chosen={seed};q=deque([seed]);tree=set()
        while q and len(chosen)<min(max_papers,max_edges+1):
            pid=q.popleft()
            for a,b in neighbors(pid):
                other=b if a==pid else a
                if other==pid or not valid_id(corpus,other) or other in chosen: continue
                chosen.add(other);tree.add((a,b));q.append(other)
                if len(chosen)>=min(max_papers,max_edges+1):break
        require(len(chosen)>=3,'Seed component too small; choose another seed or ingest connected papers')
        edges=set(tree)
        for pid in sorted(chosen):
            if len(edges)>=max_edges:break
            for a,b in neighbors(pid):
                if a in chosen and b in chosen and a!=b:edges.add((a,b))
                if len(edges)>=max_edges:break
        papers=[]
        has_abstracts=bool(db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='paper_abstracts'").fetchone())
        # Bounded batches retain deterministic ordering without reading full tables.
        ordered=sorted(chosen)
        for offset in range(0,len(ordered),128):
            batch=ordered[offset:offset+128]
            marks=','.join('?' for _ in batch)
            metadata={row[0]:row[1:] for row in db.execute(
                f'SELECT id,title,authors,year,doi FROM papers WHERE source=? AND id IN ({marks})',
                (source,*batch))}
            abstracts={}
            if include_abstracts and has_abstracts:
                # One deterministic candidate per paper; only explicitly opted-in
                # public output, not raw provider records or private tables.
                for pid,excerpt,exsource in db.execute(
                    f'''SELECT paper_id,excerpt,source FROM (SELECT paper_id,excerpt,source,
                      ROW_NUMBER() OVER (PARTITION BY paper_id ORDER BY source,excerpt) AS rn
                      FROM paper_abstracts WHERE paper_id IN ({marks})) WHERE rn=1''',batch):
                    abstracts[pid]=(excerpt,exsource)
            for pid in batch:
                require(pid in metadata,'Missing corpus metadata during read-only export')
                title,authors,year,doi=metadata[pid]
                excerpt,exsource=abstracts.get(pid,(None,None))
                papers.append(normalized_paper(corpus,pid,title,authors,year,doi,excerpt,'abstract',exsource or 'Source not recorded'))
        db.rollback()
    return make_graph(corpus,'arXiv citation slice' if corpus=='arxiv' else 'Computer science citation slice',
                      'Local '+source+' metadata and verified stored citation edges; bounded weakly connected slice, not a complete citation network.',papers,edges,count)


def atomic_write(path,data):
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        temp=Path(f.name); f.write(data)
    try:
        temp.chmod(0o644);temp.replace(path)
    finally:temp.unlink(missing_ok=True)


def validate_entry(entry):
    require(isinstance(entry,dict) and set(entry)==ENTRY_KEYS,'Unexpected manifest fields')
    require(isinstance(entry['id'],str) and VERSION.fullmatch(entry['id']) and entry['corpus']==entry['id'].split('-')[0],'Invalid dataset version')
    require(isinstance(entry['sha256'],str) and re.fullmatch('[a-f0-9]{64}',entry['sha256']) and entry['id'].endswith(entry['sha256'][:24]),'Bad dataset hash')
    require(entry['file']=='datasets/'+entry['id']+'.json','Invalid dataset filename')
    require(public_text(entry['title'],1,100) and all(type(entry[k]) is int and 1<=entry[k]<=cap for k,cap in [('paperCount',MAX_PAPERS),('edgeCount',MAX_EDGES),('challengeCount',MAX_CHALLENGES)]),'Invalid manifest metadata')
    require(type(entry['active']) is bool and type(entry['bytes']) is int and 0<entry['bytes']<=MAX_FILE,'Invalid manifest size/status')


def validate_site(play=PLAY):
    manifest_path=play/'manifest.json'
    require(manifest_path.stat().st_size<=65536,'Manifest too large')
    manifest=json.loads(manifest_path.read_text())
    require(isinstance(manifest,dict) and set(manifest)=={'schemaVersion','datasets'} and type(manifest['schemaVersion']) is int and manifest['schemaVersion']==1,'Invalid manifest')
    entries=manifest['datasets']
    require(isinstance(entries,list) and 1<=len(entries)<=60,'Invalid manifest length')
    seen=set();active=set();total=0
    for e in entries:
        validate_entry(e);require(e['id'] not in seen,'Duplicate version');seen.add(e['id'])
        if e['active']:require(e['corpus'] not in active,'Multiple active snapshots');active.add(e['corpus'])
        p=play/e['file'];require(p.is_file() and not p.is_symlink() and p.stat().st_size==e['bytes'],'Missing or wrong-sized dataset')
        data=p.read_bytes();require(hashlib.sha256(data).hexdigest()==e['sha256'],'Dataset integrity mismatch');total+=len(data)
        g=validate_graph(json.loads(data))
        require(e['title']==g['title'] and e['corpus']==g['corpus'] and e['paperCount']==len(g['papers']) and e['edgeCount']==len(g['edges']) and e['challengeCount']==len(g['challenges']),'Manifest graph mismatch')
    require(active=={e['corpus'] for e in entries},'Missing active corpus')
    require(total<=MAX_TOTAL,'Lite datasets exceed 50 MiB total; retire old snapshots explicitly')
    require({p.name for p in (play/'datasets').iterdir()}=={Path(e['file']).name for e in entries},'Unexpected file in dataset directory')
    return manifest


def publish(graph,play=PLAY,keep_versions=0):
    validate_graph(graph);data=encode(graph);require(len(data)<=MAX_FILE,'Snapshot exceeds 10 MiB uncompressed; reduce export size')
    sha=hashlib.sha256(data).hexdigest();corpus=graph['corpus'];version=corpus+'-'+sha[:24]
    manifest={'schemaVersion':1,'datasets':[]}
    if (play/'manifest.json').exists():manifest=validate_site(play)
    entries=[dict(e) for e in manifest['datasets'] if e['id']!=version]
    for e in entries:
        if e['corpus']==corpus:e['active']=False
    entry={'id':version,'corpus':corpus,'title':graph['title'],'file':'datasets/'+version+'.json','sha256':sha,'bytes':len(data),
           'paperCount':len(graph['papers']),'edgeCount':len(graph['edges']),'challengeCount':len(graph['challenges']),'active':True}
    entries.append(entry);drop=[]
    if keep_versions:
        require(1<=keep_versions<=20,'Invalid retention count')
        same=[e for e in entries if e['corpus']==corpus]
        drop=same[:-keep_versions]
        entries=[e for e in entries if e not in drop]
    require(len(entries)<=60 and sum(e['bytes'] for e in entries)<=MAX_TOTAL,'Publication would exceed manifest/site budget; explicitly retire old versions')
    # Write immutable payload first; atomic manifest replacement; retired files last.
    atomic_write(play/entry['file'],data)
    atomic_write(play/'manifest.json',encode({'schemaVersion':1,'datasets':entries}))
    for e in drop:(play/e['file']).unlink()
    validate_site(play)
    print(f"Published {version}: {entry['paperCount']} papers, {entry['edgeCount']} edges, {entry['challengeCount']} challenges, {len(data):,} bytes")
    return entry


def starter(play=PLAY):
    source=json.loads((Path(__file__).parent/'starter_arxiv.json').read_text())
    papers=[normalized_paper('arxiv','ARXIV:'+p[0],p[1],p[2],p[3],excerpt=p[4] if len(p)>4 else None,kind='summary',source='Original curator summary; not an abstract') for p in source['papers']]
    edges=[('ARXIV:'+a,'ARXIV:'+b) for a,b in source['edges']]
    publish(make_graph('arxiv','arXiv · neural networks starter','Small manually checked bibliography sample. See docs/LITE.md for edge evidence; not the complete literature graph.',papers,edges,120),play)
    expanded=json.loads((Path(__file__).parent/'starter_arxiv_expansion.json').read_text())
    fields=expanded['fields']
    require(set(fields)=={'biology','neuroscience','mathematics'},'Missing expansion field')
    require([len(fields[k]) for k in ('biology','neuroscience','mathematics')]==[34,33,33],'Expansion must contain exactly 100 additional papers')
    new_rows=[p for rows in fields.values() for p in rows]
    original_ids={p[0] for p in source['papers']}
    new_ids={p[0] for p in new_rows}
    require(len(new_ids)==100 and not new_ids&original_ids,'Duplicate expansion paper')
    all_ids=original_ids|new_ids
    new_papers=[normalized_paper('arxiv','ARXIV:'+p[0],p[1],p[2],p[3]) for p in new_rows]
    added_edges=[]
    for bibliography in expanded['bibliographies']:
        a=bibliography['paper']
        require(a in new_ids and bibliography['source'].startswith(('https://arxiv.org/pdf/','https://aclanthology.org/')),'Invalid citation evidence source')
        require(all(b in all_ids and a!=b for b in bibliography['cites']),'Invalid cited paper')
        added_edges.extend(('ARXIV:'+a,'ARXIV:'+b) for b in bibliography['cites'])
    graph=make_graph('arxiv','arXiv · interdisciplinary research collection',
        'Curated citation slice across computational biology, neuroscience, mathematics and neural networks. See docs/LITE.md for bibliography evidence; not the complete literature graph.',
        papers+new_papers,edges+added_edges,500)
    publish(graph,play)
    names=['Bee Navigation','Animal Spatial Memory','Navigation Algorithms','Learning and Memory','Neural Networks','Cognition','Attention Mechanisms','Transformer Architectures','Neural Representation','Computational Biology','DNA Structure','Molecular Biology','Search and Planning','Graph Theory']
    notes={0:'This fictional study describes how bees use landmarks to find their way. It illustrates connections with spatial models.',2:'This practice paper describes algorithms that traverse connected spaces.',4:'This fictional overview introduces layers of numerical operations in neural networks.',6:'This practice description considers how attention emphasizes selected inputs.',7:'This fictional paper describes contextual representations built using attention.'}
    ps=[normalized_paper('demo',f'DEMO_{i}',f'Demo: {n}','Fictional practice data',2020,excerpt=notes.get(i),kind='practice',source='Fictional practice description') for i,n in enumerate(names)]
    pairs=[(0,1),(0,2),(1,3),(2,4),(3,5),(4,6),(5,6),(6,7),(4,8),(8,7),(9,10),(11,10),(5,9),(3,11),(2,12),(12,13),(13,8),(1,11)]
    graph=make_graph('demo','Fictional practice graph','Synthetic teaching data. No records are published papers, and no links or abstracts are genuine.',ps,[(f'DEMO_{a}',f'DEMO_{b}') for a,b in pairs],80)
    canned=challenge('DEMO_0','DEMO_7','both',4)
    if not any(c['id']==canned['id'] for c in graph['challenges']):graph['challenges'].insert(0,canned)
    publish(graph,play)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--play-dir',type=Path,default=PLAY,help='Static site play directory (for staging/test)')
    sub=parser.add_subparsers(dest='command',required=True)
    sub.add_parser('starter',help='Rebuild the original and expanded arXiv plus fictional starter snapshots offline')
    sub.add_parser('validate',help='Validate manifest, privacy allowlist, hashes, graph connectivity and exact paths')
    e=sub.add_parser('export',help='Export one real corpus from a private SQLite backup (read only)')
    e.add_argument('--db',type=Path,required=True);e.add_argument('--corpus',choices=['computer','arxiv'],required=True)
    e.add_argument('--seed');e.add_argument('--max-papers',type=int,default=5000);e.add_argument('--max-edges',type=int,default=35000)
    e.add_argument('--max-neighbors',type=int,default=250);e.add_argument('--challenges',type=int,default=500)
    e.add_argument('--include-abstracts',action='store_true',help='Only after checking rights; review all text before public publication')
    e.add_argument('--keep-versions',type=int,default=0,help='Explicitly retire older snapshots for this corpus (0 retains all); old shared URLs may break')
    args=parser.parse_args()
    if args.command=='starter':starter(args.play_dir)
    elif args.command=='validate':
        m=validate_site(args.play_dir);print(f"Validated {len(m['datasets'])} dataset versions, {sum(e['bytes'] for e in m['datasets']):,} bytes")
    else:
        g=from_db(args.db,args.corpus,args.seed,args.max_papers,args.max_edges,args.max_neighbors,args.challenges,args.include_abstracts)
        publish(g,args.play_dir,args.keep_versions)

if __name__=='__main__':main()
