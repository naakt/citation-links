"""Offline, streaming normalization of selected public scholarly metadata.

No HTTP requests, API credentials, PDFs, or private player data. Run on a
workstation with provider-authorized downloads, never on the production VPS.
"""
import argparse
import csv
import gzip
import json
import os
import re
import tempfile
import unicodedata
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MAX_LINE = 2 * 1024 * 1024
WORK = re.compile(r"W[1-9][0-9]{0,19}", re.ASCII)
DOI = re.compile(r"10\.[0-9]{4,9}/[^\s\x00-\x1f\x7f]+", re.ASCII)
OMID = re.compile(r"omid:br/[0-9]{1,32}", re.ASCII)


def outside(path):
    path = Path(path).resolve()
    if path == ROOT or ROOT in path.parents:
        raise ValueError("Inputs and outputs must be outside the Git checkout")
    return path


def work_id(value):
    if not isinstance(value, str):
        return None
    value = value.removeprefix("https://openalex.org/")
    return value if WORK.fullmatch(value) else None


def doi_id(value):
    if not isinstance(value, str):
        return None
    value = value.strip().lower().removeprefix("https://doi.org/").removeprefix("http://doi.org/").removeprefix("doi:")
    return "doi:" + value if len(value) <= 256 and DOI.fullmatch(value) and value.isascii() else None


def identifier(value):
    if not isinstance(value, str):
        return None
    value = value.strip()
    if OMID.fullmatch(value):
        return value
    return doi_id(value) or work_id(value.removeprefix("openalex:"))


def clean(value, cap):
    if not isinstance(value, str):
        return ""
    return " ".join("".join(c if not unicodedata.category(c).startswith("C") else " " for c in value).split())[:cap].rstrip()


def count(value):
    return value if type(value) is int and 0 <= value <= 2_147_483_647 else None


def opened(path):
    path = outside(path)
    return (gzip.open if path.suffix == ".gz" else open)(path, "rt", encoding="utf-8-sig", newline="")


def lines(path):
    with opened(path) as stream:
        while True:
            line = stream.readline(MAX_LINE + 1)
            if not line:
                break
            if len(line) > MAX_LINE:
                raise ValueError("Input record exceeds 2 Mi characters")
            yield line


def rows(path, fields):
    csv.field_size_limit(MAX_LINE)
    reader = csv.DictReader(lines(path), strict=True)
    if not reader.fieldnames or len(set(reader.fieldnames)) != len(reader.fieldnames) or not set(fields) <= set(reader.fieldnames):
        raise ValueError("Missing or duplicate CSV columns")
    for row in reader:
        if None in row or any(row[f] is None for f in fields):
            raise ValueError("Malformed CSV row")
        yield row


def works(paths, stats):
    for path in paths:
        for line in lines(path):
            obj = json.loads(line)
            if not isinstance(obj, dict):
                raise ValueError("Expected OpenAlex work object")
            pid, title = work_id(obj.get("id")), clean(obj.get("display_name") or obj.get("title"), 400)
            if not pid or not title:
                stats["skipped_works"] += 1
                continue
            authorships = obj.get("authorships") or []
            if not isinstance(authorships, list):
                raise ValueError("Invalid authorships")
            names = []
            for item in authorships[:12]:
                author = item.get("author") if isinstance(item, dict) else None
                if isinstance(author, dict):
                    name = clean(author.get("display_name"), 100)
                    if name:
                        names.append(name)
            authors = clean(", ".join(names) + (" et al." if len(authorships) > 12 else ""), 500)
            year = obj.get("publication_year")
            year = year if type(year) is int and 1000 <= year <= 2100 else None
            yield {"kind": "work", "id": pid, "title": title, "authors": authors,
                   "year": year, "doi": doi_id(obj.get("doi")), "cited_by": count(obj.get("cited_by_count")),
                   "references": count(obj.get("referenced_works_count"))}
            refs = obj.get("referenced_works")
            if refs is None:
                stats["works_without_reference_list"] += 1
                continue
            if not isinstance(refs, list):
                raise ValueError("Invalid referenced_works")
            for target in refs:
                target = work_id(target)
                if target and target != pid:
                    yield {"kind": "edge", "from": pid, "to": target, "source": "openalex"}
                else:
                    stats["skipped_edges"] += 1


def meta(paths, stats):
    # Current Index dumps use OMIDs. Resolve using exact identifiers from
    # Meta, never fuzzy matching titles or guessing among multiple DOIs.
    for path in paths:
        for row in rows(path, ("id",)):
            ids = {identifier(value) for value in row["id"].split()} - {None}
            omids = sorted(x for x in ids if OMID.fullmatch(x))
            dois = sorted(x for x in ids if x.startswith("doi:"))
            if len(omids) == len(dois) == 1:
                yield {"kind": "alias", "omid": omids[0], "doi": dois[0]}
            else:
                stats["skipped_aliases"] += 1


def edge_rows(paths, source, stats):
    for path in paths:
        for row in rows(path, ("citing", "cited")):
            parse = work_id if source == "openalex" else identifier
            a, b = parse(row["citing"]), parse(row["cited"])
            if a and b and a != b:
                yield {"kind": "edge", "from": a, "to": b, "source": source}
            else:
                stats["skipped_edges"] += 1


def normalize(args):
    output = outside(args.output)
    if output.exists():
        raise ValueError("Refusing to overwrite an existing output")
    if not args.openalex or not args.openalex_release or (args.oc_index or args.oc_meta) and not args.oc_release:
        raise ValueError("Identify source releases; OpenAlex work input is required")
    if args.oc_meta and not args.oc_index:
        raise ValueError("Meta input requires Index input")
    for version in (args.openalex_release, args.oc_release):
        if version and not re.fullmatch(r"[A-Za-z0-9_.-]{1,80}", version):
            raise ValueError("Use a short release identifier")
    if not (1 <= args.max_works <= 1_000_000 and 1 <= args.max_edges <= 10_000_000 and
            1 <= args.max_aliases <= 2_000_000 and 1 <= args.max_mib <= 4096):
        raise ValueError("Invalid normalization caps")
    stats = Counter()
    streams = (works(args.openalex, stats), edge_rows(args.oa_edges, "openalex", stats),
               meta(args.oc_meta, stats), edge_rows(args.oc_index, "opencitations", stats))
    caps = {"work": args.max_works, "edge": args.max_edges, "alias": args.max_aliases}
    fd, tmp = tempfile.mkstemp(prefix=".citation-", dir=output.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            def write(event):
                data = (json.dumps(event, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode()
                if stream.tell() + len(data) > args.max_mib * 1024 * 1024:
                    raise ValueError("Output size cap exceeded; prefilter inputs off-host")
                stream.write(data)
            write({"kind": "header", "schema": 1, "openalex": args.openalex_release,
                   "opencitations": args.oc_release or None})
            for events in streams:
                for event in events:
                    kind = event["kind"]
                    stats[kind] += 1
                    if stats[kind] > caps[kind]:
                        raise ValueError("Record cap exceeded; prefilter inputs off-host")
                    write(event)
            if not stats["work"] or not stats["edge"]:
                raise ValueError("No usable works or citations")
            write({"kind": "end", "counts": dict(stats)})
            stream.flush()
            os.fsync(stream.fileno())
        # No overwrite even when another process creates the destination.
        os.link(tmp, output)
        return dict(stats)
    finally:
        os.unlink(tmp)


def parser():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--openalex", action="append", required=True, help="Selected works JSONL[.gz], repeatable")
    p.add_argument("--openalex-release", required=True)
    p.add_argument("--oa-edges", action="append", default=[], help="Optional citing,cited OpenAlex ID CSV[.gz]")
    p.add_argument("--oc-index", action="append", default=[], help="Selected Index citing,cited CSV[.gz]")
    p.add_argument("--oc-meta", action="append", default=[], help="Selected Meta id CSV[.gz]")
    p.add_argument("--oc-release", default="")
    p.add_argument("--output", required=True)
    p.add_argument("--max-works", type=int, default=100_000)
    p.add_argument("--max-edges", type=int, default=1_000_000)
    p.add_argument("--max-aliases", type=int, default=500_000)
    p.add_argument("--max-mib", type=int, default=1024)
    return p


if __name__ == "__main__":
    try:
        print(json.dumps(normalize(parser().parse_args()), sort_keys=True))
    except (OSError, ValueError, csv.Error, UnicodeError) as exc:
        # Never echo source rows, filenames, or arbitrary exception details.
        raise SystemExit("Ingestion failed (" + type(exc).__name__ + "); inspect input locally")
