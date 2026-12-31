# Full VPS catalogue: offline ingestion

OpenAlex is the canonical work ID and initial metadata/citation source; OpenCitations is a supplemental directed citation source. Both providers publish CC0 bibliographic/citation datasets. Review their current service terms before downloading. Use [OpenAlex snapshots](https://help.openalex.org/tutorials/download-the-snapshot/) and [OpenCitations Index and Meta downloads](https://download.opencitations.net/). Do not scrape Google Scholar, fetch PDFs, commit datasets, or ingest on the 1 GiB VPS or GitHub Actions runner. arXiv, Crossref and Semantic Scholar enrichment is deferred; the public Lite graph remains unchanged.

## Prepare a selected subset on a workstation

The public global dumps are much larger than both VPS disks combined. Select a connected subject slice of OpenAlex works off-host (e.g. filtered export of up to 100,000 works and one million candidate links). Use official downloads or authorized API exports and keep release identifiers/checksums. Selection from Parquet or provider APIs is a separate operator step; this tool consumes JSON Lines works (plain or gzip). Fields: id, title/display_name, publication_year, doi, authorships[].author.display_name, referenced_works, referenced_works_count and cited_by_count. No abstract, full text, contact data or author profile is retained. If the selected release does not provide linked referenced_works, pre-export resolved OpenAlex IDs in a CSV with citing,cited columns and use --oa-edges. Missing reference lists are reported, not invented.

OpenCitations current Index CSV uses citing/cited OMIDs; prepare the corresponding Meta CSV id column (space-separated omid:br/... and doi:... identifiers). The tool also accepts explicit DOI endpoints, e.g. DOI-only COCI exports. Filter Index to relevant endpoints and Meta to relevant OMIDs on the workstation. Do not pipe entire compressed global dumps into production. Extract ZIP archives off-host first; only plain or gzip input is supported. Distinct or ambiguous DOI mappings must not be guessed. The downstream builder resolves both endpoints against selected OpenAlex papers; unmatched identifiers are discarded with counts.

Example on a workstation (paths outside the checkout; create a private working directory first):

```sh
umask 077
python3 tools/catalog/ingest.py \
  --openalex /data/citation-import/works.jsonl.gz --openalex-release 2026-10 \
  --oc-meta /data/citation-import/meta.csv.gz --oc-index /data/citation-import/index.csv.gz \
  --oc-release 2026-07 --output /data/citation-import/normalized.jsonl
sha256sum /data/citation-import/normalized.jsonl
```

All inputs and output must be outside the Git checkout. Repeat input options for independently prepared shards. Defaults: 100k work events, 1M edge events, 500k alias events, 1 GiB normalized output; configurable hard limits 1M/10M/2M/4 GiB. These are candidate-event counts before deduplication (including unresolved links), not guaranteed final graph counts. Reduce/filter inputs if a bound is exceeded; the tool fails atomically rather than silently truncating the catalogue. It streams bounded records, writes a private temporary file, validates an end count, and never overwrites an existing output. Review aggregate skipped/missing counts before building a release. Store raw file hashes and exact provider release labels in the private import manifest. No credentials or external network needed by the normalizer.

The versioned normalized NDJSON interchange includes a release header, allowlisted work rows, explicit directed edges with provider provenance, OMID-to-DOI aliases, and final counters. It is an intermediate artifact only, not a deployed database or a public dataset. The indexed SQLite builder and runtime integration are described in [VPS catalogue storage](CATALOG_SQLITE.md).

## Test

```sh
python3 -m unittest discover -s tools/catalog/tests -p 'test_*.py'
```

Fixtures are synthetic and generated in temporary storage; no real bulk files belong in Git.

For a machine-size decision, verified SSH transfer, attached-SSD staging and rollback, see [off-host release runbook](CATALOG_TRANSFER.md).
