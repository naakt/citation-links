"""Reproduce the isolated game's public, minimal catalogue from the pinned Lite snapshot."""
import argparse
import re
import hashlib
import json
from pathlib import Path
import sys

REPO = Path(__file__).resolve().parents[3]
ROOT = REPO / "lite" / "play" / "library-mode"
SOURCE_ID = "arxiv-2d6e219db979a52684123227"
SOURCE_HASH = "2d6e219db979a52684123227f74703543c6ccd605e0bb8ac1f0cb480b52890ca"
CATALOG_HASH = "ff62801dbefe0f0d751f76fdb7476fd7509eb9508c0f4409f9bfd611c257bc3b"

def project(raw, source_id=SOURCE_ID, source_hash=SOURCE_HASH, expected_hash=CATALOG_HASH):
    if hashlib.sha256(raw).hexdigest() != source_hash:
        raise ValueError("Source snapshot does not match the reviewed SHA-256")
    src = json.loads(raw)
    ids = {paper["id"]: i for i, paper in enumerate(src["papers"])}
    result = {
        "schema": 1,
        "source": source_id,
        "sourceSha256": source_hash,
        "papers": [[p["id"], p["title"], p["year"], p["authors"]] for p in src["papers"]],
        "edges": [[ids[a], ids[b]] for a, b in src["edges"]],
        "challenges": [
            [c["id"], ids[c["start"]], ids[c["target"]], c["direction"], c["minHops"]]
            for c in src["challenges"]
        ],
    }
    encoded = (json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    if expected_hash and hashlib.sha256(encoded).hexdigest() != expected_hash:
        raise ValueError("Projection does not match the reviewed catalogue")
    return encoded

def register_pack(source, source_id, source_hash, name):
    """Only import a separately reviewed public Lite-format snapshot."""
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,63}", source_id):
        raise ValueError("Invalid source ID")
    if not re.fullmatch(r"[0-9a-f]{64}", source_hash) or not name.strip() or len(name) > 120:
        raise ValueError("Provide the reviewed source hash and collection name")
    raw = source.read_bytes()
    if len(raw) > 32 * 1024 * 1024:
        raise ValueError("Source exceeds import size limit")
    data = project(raw, source_id, source_hash, None)
    if len(data) > 8 * 1024 * 1024:
        raise ValueError("Projected catalogue exceeds the 8 MiB limit; split the reviewed data")
    manifest_path = ROOT / "content-manifest.json"
    manifest = json.loads(manifest_path.read_text())
    if len(manifest["catalogues"]) >= 16 or any(c["id"] == source_id for c in manifest["catalogues"]):
        raise ValueError("Duplicate catalogue ID or catalogue limit reached")
    rel = "content/" + source_id + ".json"
    out = ROOT / rel
    if out.exists():
        raise ValueError("Catalogue file already exists")
    # Validate structure and every shortest path before writing both artifacts.
    import subprocess
    validator = ROOT / "engine.mjs"
    check = "import {buildCatalog} from " + json.dumps(validator.as_uri()) + "; process.stdin.setEncoding('utf8'); let s=''; for await (const x of process.stdin) s+=x; buildCatalog(JSON.parse(s));"
    subprocess.run(["node", "--input-type=module", "-e", check], input=data, check=True)
    out.parent.mkdir(exist_ok=True)
    out.write_bytes(data)
    manifest["catalogues"].append({"id": source_id, "name": name, "file": rel, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
    print("Registered reviewed public catalogue. Run verify-content.mjs and review the diff.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write", action="store_true", help="reproduce the original pinned starter pack")
    parser.add_argument("--source", type=Path, help="reviewed public Lite-format source for a new pack")
    parser.add_argument("--source-id")
    parser.add_argument("--source-sha256")
    parser.add_argument("--name")
    args = parser.parse_args()
    if args.source:
        if args.write or not all((args.source_id, args.source_sha256, args.name)):
            parser.error("new pack requires --source-id, --source-sha256 and --name (not --write)")
        register_pack(args.source, args.source_id, args.source_sha256, args.name)
    else:
        if args.source_id or args.source_sha256 or args.name:
            parser.error("new-pack options require --source")
        source = REPO / "shared" / "play" / "datasets" / (SOURCE_ID + ".json")
        data = project(source.read_bytes())
        if args.write:
            (ROOT / "catalog.json").write_bytes(data)
        elif (ROOT / "catalog.json").read_bytes() != data:
            raise SystemExit("Checked-in catalogue differs from reviewed projection")
        print("Verified public source and compact library catalogue")
