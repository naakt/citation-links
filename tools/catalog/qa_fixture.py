"""Generate a disposable, wholly synthetic large catalogue; never use as real data."""
import argparse
import json
from pathlib import Path
from ingest import outside, normalize, parser as ingest_parser
from build import build, parser as build_parser

def fixture(directory, size):
    directory=outside(directory)
    directory.mkdir(parents=True,exist_ok=False)
    works=directory/"works.jsonl"
    output=directory/"normalized.jsonl"
    database=directory/"citations.sqlite"
    with works.open("x",encoding="utf-8") as f:
        for i in range(size):
            f.write(json.dumps({"id":f"W{i+1}","title":f"Synthetic QA work {i+1}",
                "publication_year":2020,"doi":f"10.9999/synthetic-{i+1}",
                "referenced_works":[f"W{(i+j)%size+1}" for j in range(1,11)]})+"\n")
    try:
        normalize(ingest_parser().parse_args(["--openalex",str(works),"--openalex-release","SYNTHETIC-QA",
            "--output",str(output),"--max-works",str(size),"--max-edges",str(size*10)]))
        return build(build_parser().parse_args(["--input",str(output),"--output",str(database)]))
    finally:
        works.unlink(missing_ok=True)
        output.unlink(missing_ok=True)

if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("directory")
    p.add_argument("--papers",type=int,default=100000)
    a=p.parse_args()
    if not 100<=a.papers<=100000:
        p.error("Synthetic QA size must be 100–100000")
    print(json.dumps(fixture(a.directory,a.papers),sort_keys=True))
