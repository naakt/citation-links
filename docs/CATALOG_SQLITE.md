# Indexed full-game catalogue and race editions

The VPS has one vCPU, 1 GiB RAM and a separate 20 GB catalogue SSD. Prepare databases on a workstation. Release validation accepts up to 125,000 papers and 1,000,000 directed citations on disk. The server loads one edition of at most 5,000 papers and 35,000 citations.

## January 2027 OpenAlex candidate

| | Previous catalogue | Proposed catalogue |
| --- | ---: | ---: |
| Papers on disk | 99,996 | 123,990 |
| Directed citations on disk | 774,005 | 991,607 |
| Standalone SQLite bytes | 46,850,048 | 58,253,312 |
| Papers in the playable edition | 5,000 | 5,000 |
| Directed citations in the playable edition | 29,878 | 35,000 |
| Verified challenges | 496 | 496 |

The preparation workstation reused the archived 2000–2024 OpenAlex selection and added 1995–1999 and 2025 using the same query. Each year contributes up to 4,000 DOI-bearing computer science articles with references, ordered by citation count. The sample favors frequently cited articles. All previous paper IDs and directed citation pairs are present on disk. The new playable edition includes 4,288 papers and 32,258 directed links absent from the previous playable edition.

To reproduce the selection from the archived exports, use OpenAlex Works with filter `primary_topic.field.id:17,has_doi:true,has_references:true,type:article,publication_year:YYYY` and sort `cited_by_count:desc`. Process years ascending, retain the first titled record for each distinct work ID, and keep sorted distinct non-self references whose target is also selected. Preserve the provider reference count. Archive the source pages and their checksums off-host because live rankings change. [OpenAlex Works API](https://help.openalex.org/api/)

From the private build directory, using the repository path in `REPO`, build the archived selection and verify its release manifest:

```sh
python3 "$REPO/tools/catalog/ingest.py" --openalex selected.jsonl.gz \
  --openalex-release OpenAlex-20270101-CS17-1995-2025 \
  --max-works 125000 --max-edges 1000000 --output normalized.jsonl
python3 "$REPO/tools/catalog/build.py" --input normalized.jsonl \
  --seed W4366208220 --output citations.sqlite
python3 "$REPO/tools/catalog/release_manifest.py" create citations.sqlite release-manifest.json
python3 "$REPO/tools/catalog/release_manifest.py" verify citations.sqlite release-manifest.json
```

The seed is *DINOv2: Learning Robust Visual Features without Supervision*. It filled the existing edge budget in workstation trials. The verified candidate edition is `computer-df780aa34a888a0f73bab019`. Keeping both SQLite files for staging and rollback takes 105,103,360 bytes, in addition to player data, backups and the 2 GiB free-space reserve. Follow the [catalogue transfer and rollback procedure](CATALOG_TRANSFER.md) when scheduling the edition change. Unfinished races and edition-specific records are tied to the previous graph.

## Build and validate on a workstation

Normalize selected OpenAlex and OpenCitations sources according to [ingestion](CATALOG_INGESTION.md). Then:

```sh
umask 077
python3 tools/catalog/build.py --input /data/citation-import/normalized.jsonl \
  --output /data/citation-import/citations.sqlite
sha256sum /data/citation-import/citations.sqlite
```

The SQLite file is a standalone DELETE-journal database with schema version 1. Integer paper IDs compress edges; outgoing and incoming queries use the primary and reverse indexes. DOI aliases resolve only when a DOI maps to exactly one selected work; ambiguous OMIDs, unknown endpoints and self-links are excluded. Edges are deduplicated across sources and retain bitmask provenance (1 OpenAlex, 2 OpenCitations, 3 both). A duplicate OpenAlex ID with conflicting metadata aborts instead of choosing arbitrarily. Aggregate metadata records source release identifiers and counts. Check summary, source provenance and skipped edges before approving. The builder checks SQLite integrity and foreign keys, compacts the file off-host, refuses overwrite and caps the database at 4 GiB. Keep intermediate files, checksums and backups private and outside Git.

## Playable limits

The disk catalogue retains the selected papers and citations, but gameplay uses one explicitly bounded **race edition** (up to 5,000 papers, 35,000 directed edges, 128 unique adjacent papers per node, 500 verified two-way challenges, at most eight distinct destination papers). The edition is a deterministic connected discovery tree with additional real edges, not all citations in the full catalogue. Edges omitted by the edition bounds are not playable; its shortest routes and counts differ from the global literature graph. Provider-level citation/reference counts, when available, are stored separately and may differ from edition degree. No global graph traversal or arbitrary paper/target search is performed during game requests. To rotate content, build a new edition off-host with a reviewed seed (`--seed W…`) and new database. This is intentionally a bounded first rollout, not a claim that the full catalogue is simultaneously playable.

The server opens the catalogue read-only, verifies schema and the bounded edition SHA-256, rejects oversized/invalid/incorrectly solved editions and closes the database connection after loading the edition. The existing game uses cached reverse BFS, with a maximum of eight destinations matching the cache. Choices, clock, score, queue and rankings remain server-authoritative. The edition digest pins the race and leaderboard scope. Updating it invalidates incompatible in-progress races; plan a maintenance window. No external API dependency, no network lookup, no new user accounts or HTTP endpoints for arbitrary database access. The existing health endpoint reports the active edition version.

## Deploy

Use the approved image from the existing offline image pipeline. Keep the root-owned catalogue directory on the mounted attached SSD, separate from `players/` and backups. Install the trusted, reviewed standalone file at `/srv/citation-data/catalog/citations.sqlite`; the image runs as UID/GID 1000 and needs only read permission. Never include a journal, WAL or SHM sidecar. Retain the previous verified file off-host or within the attached disk budget. The catalogue overlay is read-only and mounts into online only. Do not mount in Caddy or expose the SQLite file publicly. The separate player DB continues to use WAL and existing backup/retention safeguards.

```sh
ONLINE=1 CATALOG=1 CATALOG_VERSION="$APPROVED_EDITION" sh deploy/vps/release.sh plan game.example.org
ONLINE=1 CATALOG=1 CATALOG_VERSION="$APPROVED_EDITION" sh deploy/vps/release.sh deploy game.example.org
ONLINE=1 CATALOG=1 CATALOG_VERSION="$APPROVED_EDITION" sh deploy/vps/release.sh verify game.example.org
curl -fsS https://game.example.org/online/health
```

Compare the returned `catalogVersion` to the builder's edition identifier. An explicitly configured missing or invalid catalogue fails startup; it does not silently revert to Lite. Omitting CATALOG uses the bundled starter edition. Do not run deployment until the catalogue and dependent PRs have been reviewed. See [the secure transfer and rollback runbook](CATALOG_TRANSFER.md) for the approved release manifest. Set APPROVED_EDITION from the reviewed manifest before executing the examples.

Keep at least 5 GB system disk free, 2 GiB attached disk free and 150 MiB available host RAM. Size the catalogue and transfer staging/rollback copies **in addition to** player data, WAL and backup retention. Do not exceed the 128 MiB Caddy / 448 MiB Node container limits or 128 MiB V8 old-space cap. Use no container swap. No production service added; no import in the running stack.

## QA

```sh
python3 -m unittest discover -s tools/catalog/tests -p 'test_*.py'
node --test online/test/*.test.mjs
# Disposable runner only; real constrained Caddy + API, generated 100k/1M fixture:
RUN_ONLINE_BROWSER=1 QA_CATALOG=1 sh deploy/vps/test.sh
```

The synthetic fixture creates 100k papers and 1M directed edges off-host, then uses a 5k-paper edition. The existing container suite pins both containers to one logical CPU and hard memory limits, tests local TLS browser queue/race flow, then 5/10/20 concurrent HTTP clients, zero OOM/restarts and p95 <= 500 ms. It asserts the catalogue mount is read-only. No fixture or database is committed/published. Whole-host acceptance on the real Debian VPS remains necessary; generated fixtures do not establish real citation-degree distributions or actual production capacity.

Local synthetic acceptance (one pinned logical CPU, 128 MiB V8 heap, 20 seconds per stage, API and load driver sharing the CPU): database 37,797,888 bytes (36.05 MiB); 5/10/20 clients p95 42.03/50.07/91.45 ms, 1/6/9 completed races respectively, 77.3 MiB peak sampled API RSS. The full Docker/Chromium run is delegated to CI; Docker and Chromium were unavailable in the local executor. RSS is not cgroup memory and this test does not include Caddy or Debian host overhead.
