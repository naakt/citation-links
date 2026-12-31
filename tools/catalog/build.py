"""Build a versioned, read-only catalogue and bounded race edition off-host."""
import argparse
from collections import Counter, deque
import hashlib
import json
import os
from pathlib import Path
import random
import re
import sqlite3
import tempfile

from ingest import outside, lines, work_id, doi_id, identifier, clean, count, OMID

SCHEMA = 1
MAX_DB = 4 * 1024**3
MAX_PAYLOAD = 8 * 1024**2
MAX_WORK, MAX_EDGE, MAX_ALIAS = 1_000_000, 10_000_000, 2_000_000

DDL = """
PRAGMA foreign_keys=ON;
PRAGMA journal_mode=DELETE;
PRAGMA synchronous=NORMAL;
PRAGMA cache_size=-16384;
PRAGMA temp_store=FILE;
PRAGMA user_version=1;
CREATE TABLE papers(
  id INTEGER PRIMARY KEY, openalex TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
  authors TEXT NOT NULL, year INTEGER, doi TEXT, cited_by INTEGER, references_count INTEGER
);
CREATE INDEX paper_doi ON papers(doi) WHERE doi IS NOT NULL;
CREATE TABLE raw_edges(a TEXT NOT NULL,b TEXT NOT NULL,source INTEGER NOT NULL,
  PRIMARY KEY(a,b,source)) WITHOUT ROWID;
CREATE TABLE raw_aliases(omid TEXT NOT NULL,doi TEXT NOT NULL,
  PRIMARY KEY(omid,doi)) WITHOUT ROWID;
CREATE TABLE xref(key TEXT PRIMARY KEY,paper INTEGER NOT NULL REFERENCES papers(id)) WITHOUT ROWID;
CREATE TABLE edges(citing INTEGER NOT NULL REFERENCES papers(id), cited INTEGER NOT NULL REFERENCES papers(id),
  provenance INTEGER NOT NULL CHECK(provenance IN (1,2,3)), CHECK(citing<>cited),
  PRIMARY KEY(citing,cited)) WITHOUT ROWID;
CREATE INDEX edge_reverse ON edges(cited,citing);
CREATE TABLE edition(version TEXT PRIMARY KEY,sha256 TEXT NOT NULL,payload TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL) WITHOUT ROWID;
"""


def require(ok, message):
    if not ok:
        raise ValueError(message)


def exact(obj, *keys):
    require(isinstance(obj, dict) and set(obj) == set(keys), "Invalid normalized record")


def import_events(db, path):
    events = iter(lines(path))
    header = json.loads(next(events, "{}"))
    exact(header, "kind", "schema", "openalex", "opencitations")
    require(header["kind"] == "header" and header["schema"] == 1, "Invalid header")
    release = lambda v: isinstance(v, str) and re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", v)
    require(release(header["openalex"]) and (header["opencitations"] is None or release(header["opencitations"])), "Invalid release")
    counts = Counter()
    end = None
    caps = {"work": MAX_WORK, "edge": MAX_EDGE, "alias": MAX_ALIAS}
    for line in events:
        event = json.loads(line)
        require(isinstance(event, dict), "Invalid record")
        kind = event.get("kind")
        if kind == "end":
            exact(event, "kind", "counts")
            end = event["counts"]
            break
        require(kind in caps and counts[kind] < caps[kind], "Record cap exceeded")
        counts[kind] += 1
        if kind == "work":
            exact(event, "kind", "id", "title", "authors", "year", "doi", "cited_by", "references")
            p = event
            require(work_id(p["id"]) == p["id"] and p["id"] is not None, "Invalid work identifier")
            require(bool(p["title"]) and clean(p["title"], 400) == p["title"] and clean(p["authors"], 500) == p["authors"], "Invalid paper text")
            require(p["year"] is None or type(p["year"]) is int and 1000 <= p["year"] <= 2100, "Invalid year")
            require(p["doi"] is None or doi_id(p["doi"]) == p["doi"], "Invalid DOI")
            require(all(p[k] is None or count(p[k]) == p[k] and type(p[k]) is int for k in ("cited_by", "references")), "Invalid citation count")
            values = tuple(p[k] for k in ("id", "title", "authors", "year", "doi", "cited_by", "references"))
            result = db.execute("INSERT OR IGNORE INTO papers(openalex,title,authors,year,doi,cited_by,references_count) VALUES (?,?,?,?,?,?,?)", values)
            if result.rowcount == 0:
                require(db.execute("SELECT openalex,title,authors,year,doi,cited_by,references_count FROM papers WHERE openalex=?", (p["id"],)).fetchone() == values,
                        "Conflicting duplicate OpenAlex work")
        elif kind == "alias":
            exact(event, "kind", "omid", "doi")
            require(header["opencitations"] is not None and isinstance(event["omid"], str) and OMID.fullmatch(event["omid"]) and
                    event["doi"] is not None and doi_id(event["doi"]) == event["doi"], "Invalid Meta alias")
            db.execute("INSERT OR IGNORE INTO raw_aliases VALUES (?,?)", (event["omid"], event["doi"]))
        else:
            exact(event, "kind", "from", "to", "source")
            source = event["source"]
            parse = work_id if source == "openalex" else identifier
            a, b = event["from"], event["to"]
            require(source in ("openalex", "opencitations") and (source == "openalex" or header["opencitations"] is not None) and
                    a is not None and b is not None and parse(a) == a and parse(b) == b and a != b, "Invalid citation")
            db.execute("INSERT OR IGNORE INTO raw_edges VALUES (?,?,?)", (a, b, 1 if source == "openalex" else 2))
    require(isinstance(end, dict) and all(type(end.get(k, 0)) is int and end.get(k, 0) == counts[k] for k in caps)
            and next(events, None) is None and counts["work"] and counts["edge"], "Missing or inconsistent end record")
    db.commit()
    db.executescript("""
      INSERT INTO xref SELECT openalex,id FROM papers;
      INSERT INTO xref SELECT doi,min(id) FROM papers WHERE doi IS NOT NULL GROUP BY doi HAVING count(*)=1;
      INSERT INTO xref SELECT a.omid,x.paper FROM
        (SELECT omid,min(doi) doi FROM raw_aliases GROUP BY omid HAVING count(*)=1) a
        JOIN xref x ON x.key=a.doi;
      INSERT INTO edges
        SELECT a.paper,b.paper,sum(DISTINCT r.source)
        FROM raw_edges r JOIN xref a ON a.key=r.a JOIN xref b ON b.key=r.b
        WHERE a.paper<>b.paper GROUP BY a.paper,b.paper;
    """)
    summary = {"works": db.execute("SELECT count(*) FROM papers").fetchone()[0],
               "edges": db.execute("SELECT count(*) FROM edges").fetchone()[0],
               "matched_both": db.execute("SELECT count(*) FROM edges WHERE provenance=3").fetchone()[0],
               "ambiguous_dois": db.execute("SELECT count(*) FROM (SELECT doi FROM papers WHERE doi IS NOT NULL GROUP BY doi HAVING count(*)>1)").fetchone()[0],
               "ambiguous_omids": db.execute("SELECT count(*) FROM (SELECT omid FROM raw_aliases GROUP BY omid HAVING count(*)>1)").fetchone()[0],
               "unresolved_or_self_candidate_edges": db.execute("""SELECT count(*) FROM raw_edges r
                  LEFT JOIN xref a ON r.a=a.key LEFT JOIN xref b ON r.b=b.key
                  WHERE a.paper IS NULL OR b.paper IS NULL OR a.paper=b.paper""").fetchone()[0]}
    db.executescript("DROP TABLE raw_edges; DROP TABLE raw_aliases; DROP TABLE xref;")
    return header, summary


def make_edition(db, header, seed, max_papers, max_edges, degree, challenge_count):
    # Both directions are actual references. Retain the discovery tree before
    # adding extra edges so no selected work becomes disconnected.
    if seed:
        root = db.execute("SELECT id FROM papers WHERE openalex=?", (seed,)).fetchone()
    else:
        root = db.execute("SELECT citing FROM edges ORDER BY citing,cited LIMIT 1").fetchone()
    require(root is not None, "No connected seed")
    chosen = {root[0]}
    queue = deque(chosen)
    graph_edges = set()
    adjacency = {root[0]: set()}
    def add(a, b):
        if (a, b) in graph_edges:
            return
        if b not in adjacency[a] and (len(adjacency[a]) >= degree or len(adjacency[b]) >= degree):
            return
        if len(graph_edges) >= max_edges:
            return
        graph_edges.add((a, b))
        adjacency[a].add(b)
        adjacency[b].add(a)

    def candidates(p):
        for (q,) in db.execute("SELECT cited FROM edges WHERE citing=? ORDER BY cited LIMIT ?", (p, degree)):
            yield p, q, q
        for (q,) in db.execute("SELECT citing FROM edges WHERE cited=? ORDER BY citing LIMIT ?", (p, degree)):
            yield q, p, q
    while queue and len(chosen) < max_papers:
        p = queue.popleft()
        for a,b,q in candidates(p):
            if q in chosen or len(chosen) >= max_papers or len(adjacency[p]) >= degree:
                continue
            if len(graph_edges) >= max_edges:
                break
            adjacency[q] = set()
            chosen.add(q)
            queue.append(q)
            add(a,b)
    require(len(chosen) >= 3, "Seed component too small")
    for p in sorted(chosen):
        for a,b,q in candidates(p):
            if q in chosen:
                add(a,b)
            if len(graph_edges) == max_edges:
                break
        if len(graph_edges) == max_edges:
            break

    records = {}
    for p in sorted(chosen):
        oid,title,authors,year,doi,cited,refs = db.execute(
            "SELECT openalex,title,authors,year,doi,cited_by,references_count FROM papers WHERE id=?", (p,)).fetchone()
        records[p] = {"id": oid, "title": title, "authors": authors, "year": year,
                      "doi": doi[4:] if doi else None, "url": "https://openalex.org/"+oid,
                      "providerCitedBy": cited, "providerReferences": refs}
    # Limit distinct target BFS to eight, matching the engine's distance
    # cache. An arbitrary client cannot select a new target or start.
    rng = random.Random(20261231)
    targets = sorted(chosen)
    rng.shuffle(targets)
    challenges = []
    for target in targets[:8]:
        distance = {target: 0}
        bfs = deque([target])
        while bfs:
            p = bfs.popleft()
            for q in sorted(adjacency[p]):
                if q not in distance:
                    distance[q] = distance[p]+1
                    bfs.append(q)
        starts = sorted(p for p,d in distance.items() if 2 <= d <= 12)
        rng.shuffle(starts)
        for start in starts[:max(1, challenge_count//min(8,len(targets)))]:
            s,t = records[start]["id"],records[target]["id"]
            digest = hashlib.sha256(f"{s}|{t}|both".encode()).hexdigest()[:20]
            challenges.append({"id":"c-"+digest,"start":s,"target":t,"direction":"both","minHops":distance[start]})
    require(challenges, "No two-hop challenge in selected edition; choose a different seed")
    graph = {"schemaVersion":1,"corpus":"computer","title":"Full VPS scholarly catalogue edition",
             "sourceNote": "OpenAlex " + header["openalex"] + "; OpenCitations " + (header["opencitations"] or "not used"),
             "papers":sorted(records.values(),key=lambda p:p["id"]),
             "edges":sorted([records[a]["id"],records[b]["id"]] for a,b in graph_edges),
             "challenges":challenges[:challenge_count]}
    payload = json.dumps(graph, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    require(len(payload.encode()) <= MAX_PAYLOAD, "Edition payload too large")
    digest = hashlib.sha256(payload.encode()).hexdigest()
    version = "computer-"+digest[:24]
    db.execute("INSERT INTO edition VALUES (?,?,?)", (version,digest,payload))
    return {"edition":version,"edition_papers":len(chosen),"edition_edges":len(graph_edges),
            "challenges":len(graph["challenges"])}


def build(args):
    input_path, output = outside(args.input), outside(args.output)
    require(not output.exists(), "Refusing to overwrite catalogue")
    require(3 <= args.edition_papers <= 5000 and args.edition_papers-1 <= args.edition_edges <= 35000 and
            2 <= args.degree <= 128 and 8 <= args.challenges <= 500, "Invalid edition bounds")
    require(args.seed is None or work_id(args.seed) == args.seed, "Invalid seed")
    require(input_path.stat().st_size <= 4096 * 1024**2, "Normalized input too large")
    fd,tmp = tempfile.mkstemp(prefix=".catalog-",dir=output.parent)
    os.close(fd)
    try:
        db = sqlite3.connect(tmp)
        try:
            db.executescript(DDL)
            header, summary = import_events(db,input_path)
            summary.update(make_edition(db,header,args.seed,args.edition_papers,args.edition_edges,args.degree,args.challenges))
            db.executemany("INSERT INTO metadata VALUES (?,?)", (("sources",json.dumps(header)),("summary",json.dumps(summary))))
            db.commit()
            require(db.execute("PRAGMA quick_check").fetchall() == [("ok",)], "Integrity check failed")
            require(db.execute("PRAGMA foreign_key_check").fetchone() is None, "Foreign keys failed")
            db.execute("VACUUM")
            db.commit()
        finally:
            db.close()
        require(Path(tmp).stat().st_size <= MAX_DB, "Catalogue exceeds 4 GiB cap")
        os.link(tmp,output)
        summary["bytes"] = output.stat().st_size
        return summary
    finally:
        for suffix in ("","-journal","-wal","-shm"):
            Path(tmp+suffix).unlink(missing_ok=True)


def parser():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--input",required=True)
    p.add_argument("--output",required=True)
    p.add_argument("--seed",help="Canonical OpenAlex W identifier")
    p.add_argument("--edition-papers",type=int,default=5000)
    p.add_argument("--edition-edges",type=int,default=35000)
    p.add_argument("--degree",type=int,default=128)
    p.add_argument("--challenges",type=int,default=500)
    return p


if __name__=="__main__":
    try:
        print(json.dumps(build(parser().parse_args()),sort_keys=True))
    except (OSError,ValueError,TypeError,sqlite3.Error) as exc:
        raise SystemExit("Catalogue build failed ("+type(exc).__name__+"); inspect input locally")
