# Off-host preprocessing and SSH catalogue release plan

**Target:** the existing Debian 13 VPS, 1 vCPU / 1 GiB RAM / 25 GB system SSD plus 20 GB attached SSD. No ingestion service, global data downloads, database build, index creation, VACUUM, decompression or full graph traversal on this host. This runbook is for an administrator reviewing a prepared catalogue; it does not provision infrastructure, change firewall rules or deploy automatically.

## P0: choose where the work runs

| Option | Suitable hardware (planning estimates, not measured requirements) | Trade-off |
| --- | --- | --- |
| Existing laptop/desktop | 4 CPU threads, 8–16 GB RAM, 30–50 GB free SSD for a **prefiltered** first release | Lowest ongoing cost. Download/export selected source records only; throttle jobs and leave space for SQLite staging/temporary indexes. Do not fetch complete provider snapshots. |
| Temporary preprocessing server | 4–8 vCPU, 16–32 GB RAM, 100–250 GB scratch for targeted shards or a larger subset | Faster, repeatable and isolated from production. Shut down and delete temporary data/credentials after successful transfer. Full global dumps may need substantially larger storage and more compute. |
| Existing institutional workstation/server | Use institution-approved storage and compute | Good for large provider exports; confirm licence, acceptable-use policy, outbound SSH and transfer rules. Do not copy any restricted/private academic data into this public game. |

Prefer the laptop for the first 100k-work / 1M-candidate-link rollout. Use provider-authorized filtering or selected export/shards off-host, then the [normalizer](CATALOG_INGESTION.md) and [SQLite builder](CATALOG_SQLITE.md). If a local machine cannot hold even the targeted subset plus staging space, move the processing to a suitable separate host; the VPS hardware should not be upgraded merely to ingest data. OpenAlex supplies canonical works and citations; OpenCitations Index plus Meta adds independently sourced links through exact unambiguous DOI mappings. Preserve immutable release labels and source checksums. No API credentials, raw dumps, intermediary data, user databases or private research files in Git, artifacts, public Pages or the deployed image.

## P0: budget and inventory before transfer

Use bytes rather than advertised drive capacities (GB versus GiB). On the existing VPS, inspect:

```sh
mountpoint -q /srv/citation-data
df -h / /srv/citation-data
df -B1 /srv/citation-data
free -h
sudo du -sh /srv/citation-data/players /srv/citation-data/backups /srv/citation-data/catalog 2>/dev/null || true
docker stats --no-stream
```

A missing path is acceptable on first install, but a missing mount is a **stop**. Keep at least 5 GB system-disk free, 2 GiB attached disk free and 150 MiB available host RAM. The database hard cap is 4 GiB; the real first-release goal is much smaller. Record actual prepared file size and test the peak layout, not merely the final size:

- Existing player DB/WAL, existing backups, and estimated growth.
- Existing active catalogue plus one incoming candidate (which becomes active), and any retained previous catalogue.
- If a previous catalogue already exists, transfer it back to approved off-host storage before the next release; do not keep unbounded revisions.
- Reserve a further 2 GiB attached-SSD margin. If not enough room, stop and build a smaller catalogue. Do not stage in the 25 GB system disk, home directory or /tmp.
- A 4 GiB candidate and 4 GiB active catalogue could require 8 GiB for catalogue files alone during replacement; the 20 GB attached disk must also serve players and backup retention. Do not treat 4 GiB as a recommended release size.

## P0: prepare and verify off-host

Use a private working directory and `umask 077`. Generate the standalone SQLite file according to the builder instructions. Review aggregate works/edges/ambiguous/unresolved counts, exact provider release labels, edition ID and synthetic/real-data QA. Run the independent validation against the finished file on the preprocessing machine: SQLite quick_check/foreign_key_check, expected schema version and exact edition digest. The builder already runs integrity/foreign-key validation before compaction; repeat on the final artifact using a read-only SQLite CLI if installed:

```sh
cd /data/citation-import
sqlite3 -readonly citations.sqlite 'PRAGMA quick_check; PRAGMA foreign_key_check; PRAGMA user_version;'
sqlite3 -readonly citations.sqlite 'SELECT version,sha256 FROM edition;'
sha256sum citations.sqlite
wc -c < citations.sqlite
```

Expected: quick_check prints ok, foreign_key_check prints no rows, user_version is 1, exactly one edition. Record the full 64-character SHA-256, byte count and edition ID in the reviewed release notes privately. Verify no WAL/SHM/journal sidecars. Keep the source artifact and its checksum off-host for rollback. The digest is an integrity check, not a signature: only accept a catalogue from an independently trusted preparation/review process.

## P0: transfer final data over existing SSH

Do **not** disable SSH host-key checking, revoke existing authorized keys, open additional inbound ports, run SSH as root from a remote script, or copy a private SSH key to the VPS. Reuse the existing administrator's key and verified host fingerprint. The placeholders below must be replaced with existing authorized account/hostname; no credentials are embedded.

On the VPS as the authorized administrator, after the mount/disk checks:

```sh
sudo install -d -o root -g root -m 0755 /srv/citation-data/catalog
sudo install -d -o root -g root -m 0700 /srv/citation-data/catalog-stage /srv/citation-data/catalog-rollback
sudo install -d -o "$(id -un)" -g "$(id -gn)" -m 0700 /srv/citation-data/catalog-incoming
```

On the preprocessing machine, after verifying the SSH host key out of band:

```sh
cd /data/citation-import
rsync -av --partial --append-verify --bwlimit=4096 \
  -e 'ssh -o StrictHostKeyChecking=yes' \
  citations.sqlite deploy@game.example.org:/srv/citation-data/catalog-incoming/citations.sqlite
```

Use a dedicated incoming file, never the active catalogue. The optional bandwidth cap is KiB/s and avoids saturating connections; adjust during a quiet maintenance window. Resume interrupted transfers using the same immutable source artifact. If rsync is unavailable on either end, use `scp -o StrictHostKeyChecking=yes citations.sqlite deploy@game.example.org:/srv/citation-data/catalog-incoming/citations.sqlite` (restart the transfer if interrupted). Both use the existing SSH port. Compare actual file hash with the independently recorded expected hash; do not rely on rsync or a checksum supplied solely by the upload directory. No source dumps or compressed files are transferred; saving CPU and system-drive writes is more important than compression.

## P1: review and promote in a short maintenance window

Use an administrator-controlled root shell after the authorized upload has completed. First verify the expected mount, same filesystem for staging/active/rollback, no pre-existing stage or rollback collision, sufficient disk, reviewed main revision and already available compatible image. Do not auto-trust a newly uploaded executable or run arbitrary SQLite extensions. Move the uploaded file into root-controlled staging on the same attached filesystem; this avoids a second full copy. Keep the file readable by container UID 1000, not writable by the application.

```sh
set -eu
MOUNT=/srv/citation-data
mountpoint -q "$MOUNT"
test -f "$MOUNT/catalog-incoming/citations.sqlite"
test ! -L "$MOUNT/catalog-incoming/citations.sqlite"
test ! -e "$MOUNT/catalog-stage/citations.sqlite"
test "$(stat -c %d "$MOUNT/catalog-incoming")" = "$(stat -c %d "$MOUNT/catalog-stage")"
test "$(stat -c %d "$MOUNT/catalog-stage")" = "$(stat -c %d "$MOUNT/catalog")"
test "$(stat -c %d "$MOUNT/catalog-rollback")" = "$(stat -c %d "$MOUNT/catalog")"
mv -T -- "$MOUNT/catalog-incoming/citations.sqlite" "$MOUNT/catalog-stage/citations.sqlite"
chown root:root "$MOUNT/catalog-stage/citations.sqlite"
chmod 0444 "$MOUNT/catalog-stage/citations.sqlite"
# Compare these outputs against the independently recorded preparation values.
nice -n 10 ionice -c2 -n7 sha256sum "$MOUNT/catalog-stage/citations.sqlite"
stat -c %s "$MOUNT/catalog-stage/citations.sqlite"
```

Stop if the size/hash differs, if any SQLite sidecars exist, or if the previously prepared rollback slot is occupied. No need to run an expensive whole-database integrity scan on the small VPS when the exact verified file hash matches. Verify that nobody can write to the root-owned active/catalogue rollback directories. Do not update player state tables.

Announce maintenance and let in-progress games finish; the edition version changes rankings and incompatible unfinished races. Record the prior active image revision and edition ID. Follow the [VPS release procedure](../deploy/vps/README.md) to select a reviewed **main** checkout and preloaded image. Back up player state using the existing private backup procedure in a low-traffic window. Stop only the online container (Caddy/Lite can remain live):

```sh
cd /opt/citation-lite
export RELEASE_TAG="$(git rev-parse HEAD)"
export STATE_MOUNT=/srv/citation-data
export SITE_ADDRESS=game.example.org ONLINE_ORIGIN=https://game.example.org
export HTTP_BIND=0.0.0.0:80 HTTPS_BIND=0.0.0.0:443
docker compose --env-file /dev/null -p citation-lite \
  -f deploy/vps/compose.yaml -f deploy/vps/online.yaml -f deploy/vps/storage.yaml stop online
```

Use the actual current Compose project settings if different; confirm the online container stopped before proceeding. Move the previous catalogue into its rollback slot (if this is the first deployment, there may not be one). Then activate the candidate.

```sh
set -eu
MOUNT=/srv/citation-data
mountpoint -q "$MOUNT"
test ! -e "$MOUNT/catalog-rollback/citations.sqlite"
test -f "$MOUNT/catalog-stage/citations.sqlite"
if [ -e "$MOUNT/catalog/citations.sqlite" ]; then
  mv -T -- "$MOUNT/catalog/citations.sqlite" "$MOUNT/catalog-rollback/citations.sqlite"
fi
mv -T -- "$MOUNT/catalog-stage/citations.sqlite" "$MOUNT/catalog/citations.sqlite"
ONLINE=1 CATALOG=1 CATALOG_VERSION="$APPROVED_EDITION" sh deploy/vps/release.sh plan game.example.org
ONLINE=1 CATALOG=1 CATALOG_VERSION="$APPROVED_EDITION" sh deploy/vps/release.sh deploy game.example.org
ONLINE=1 CATALOG=1 CATALOG_VERSION="$APPROVED_EDITION" sh deploy/vps/release.sh verify game.example.org
curl -fsS https://game.example.org/online/health
```

Both moves are local renames of prepared standalone files on the same filesystem; the online service is stopped through the sequence. A failed/interrupted activation requires the rollback check below, not a blind retry. Compare the health edition ID exactly to the approved one, test a real solo race + anonymous queue, check that Pages/Lite are unchanged, and record free space, memory, no sustained swap, response latency and container restart/OOM counters. Run the documented 15–30-minute whole-host acceptance before expanding the beta.

## P1: rollback

If activation or health verification fails, stop online again using the same Compose project. Quarantine the failed candidate (or move it off-host if disk margin is insufficient), then rename the retained previous verified file into the active location. Restore the matching reviewed image revision with the existing release rollback procedure and CATALOG=1 **only if** that previous image supports the catalogue and a compatible file exists. If returning to the original bundled starter, omit CATALOG rather than supplying a mismatched file. Verify edition ID, game and local health. The catalogue rollback is independent of private player-state disaster recovery; do not overwrite or restore player state unnecessarily. Never delete the only good copy. After acceptance retain at most one on-host prior file, with longer-term copies and checksums outside the VPS.

## P2: cadence and automation

Start with manually reviewed monthly or quarterly data releases. Automate only off-host selection/normalization/build/checksum once the source quality and resource budget are understood. Keep the SSH transfer and production activation separately approved; do not grant a GitHub runner production SSH credentials or add an autonomous scheduled import to the VPS. Monitor source coverage and reproducible release IDs. Re-evaluate the size ceiling after real host acceptance; do not increase the RAM or CPU limits based solely on a synthetic fixture.


### Approved release manifest

Set APPROVED_EDITION to the exact catalogVersion from the trusted, reviewed manifest before executing the release snippets.

On the preprocessing workstation, after the existing build and provenance review, run:

```sh
python3 tools/catalog/release_manifest.py create /data/citation-import/citations.sqlite /data/citation-import/catalog-release.json
python3 tools/catalog/release_manifest.py verify /data/citation-import/citations.sqlite /data/citation-import/catalog-release.json
```

The manifest binds whole-file SHA-256, bytes, provider release evidence, exact edition and measured limits. The tool rejects marked synthetic fixtures unless explicitly enabled for disposable QA. This does not prove authenticity; operator must verify source exports and counts. Keep both files outside Git. Transfer the reviewed manifest separately, verify its trusted SHA and catalogue file hash on the VPS (do not run the bulk inspection there), and export CATALOG_VERSION from its catalogVersion value before plan/deploy/verify/rollback. Do not compare only an ID pattern.

### Versioned rotation (operator-controlled)

For regular updates build and validate a fresh catalogue off-host with the selected reviewed seed and release metadata. Keep the approved manifest and compatible image revision; re-run the one-CPU QA with actual candidate data before accepting rotation. Place the verified standalone file in root-owned catalog-stage/citations.sqlite; create root-owned catalog, catalog-stage and catalog-prev on the attached SSD (container needs read access to catalog only). During maintenance drain online, stop the service with matching settings, and run `sh deploy/vps/promote-catalog.sh TRUSTED_SHA256 APPROVED_EDITION`. It locks against release/backup, refuses running online, insufficient disk, symlinks, sidecars and existing rollback slot; streams the trusted hash, retains the previous inode and atomically renames the candidate on the same filesystem. Set CATALOG_VERSION in the root-owned profile and verify before resuming public play. The script does not read raw dumps or query the whole DB. For rollback quarantine the failed file and place the independently verified previous version in staging, with the old slot archived off-host first; never overwrite the sole good copy. Plan monthly/quarterly content review based on measured off-host data cost and user engagement, not a mandatory background import. Edition changes invalidate unfinished races and version-scope rankings/progress.
