"""Reproduce the isolated game's public, minimal catalogue from the pinned Lite snapshot."""
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent
SOURCE_ID = "arxiv-2d6e219db979a52684123227"
SOURCE_HASH = "2d6e219db979a52684123227f74703543c6ccd605e0bb8ac1f0cb480b52890ca"
CATALOG_HASH = "ff62801dbefe0f0d751f76fdb7476fd7509eb9508c0f4409f9bfd611c257bc3b"

def project(raw):
    if hashlib.sha256(raw).hexdigest() != SOURCE_HASH:
        raise ValueError("Source snapshot does not match the reviewed SHA-256")
    src = json.loads(raw)
    ids = {paper["id"]: i for i, paper in enumerate(src["papers"])}
    result = {
        "schema": 1,
        "source": SOURCE_ID,
        "sourceSha256": SOURCE_HASH,
        "papers": [[p["id"], p["title"], p["year"], p["authors"]] for p in src["papers"]],
        "edges": [[ids[a], ids[b]] for a, b in src["edges"]],
        "challenges": [
            [c["id"], ids[c["start"]], ids[c["target"]], c["direction"], c["minHops"]]
            for c in src["challenges"]
        ],
    }
    encoded = (json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    if hashlib.sha256(encoded).hexdigest() != CATALOG_HASH:
        raise ValueError("Projection does not match the reviewed catalogue")
    return encoded

if __name__ == "__main__":
    source = ROOT.parent / "public-dashboard" / "play" / "datasets" / (SOURCE_ID + ".json")
    if len(sys.argv) > 2:
        raise SystemExit("Usage: python3 library-mode/build_catalog.py [--write]")
    mode = sys.argv[1] if len(sys.argv) == 2 else "--check"
    data = project(source.read_bytes())
    if mode == "--write":
        (ROOT / "catalog.json").write_bytes(data)
    elif mode == "--check":
        if (ROOT / "catalog.json").read_bytes() != data:
            raise SystemExit("Checked-in catalogue differs from reviewed projection")
    else:
        raise SystemExit("Expected --check or --write")
    print("Verified public source and compact library catalogue")
