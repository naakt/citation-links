# Production readiness — reviewed deployment series

**Hardware envelope (all phases): Debian 13, 1 vCPU, 1 GiB RAM, 25 GB system SSD plus 20 GB attached SSD.** Caddy 128 MiB, Node/SQLite 448 MiB (128 MiB V8 old-space), 64 PIDs each, no container swap. No on-host builds, ingestion, additional DB or monitoring daemon. Keep at least 150 MiB available RAM, 5 GiB system free and 2 GiB attached free. Initial acceptance: 20 active clients, p95 <= 500 ms, zero OOM/restarts. An actual VPS test is still required.

## Review and release gate (P0)

This stack builds on #113 (and #101–#112 dependencies). Do not merge the original superseded VPS or catalogue branches in addition to the integrated stack. Reconcile concurrent main edits; review and land the stack in dependency order, preserving ancestor ancestry or retargeting the next PR. All PRs are drafts, no auto-merge. Main CI must pass before use of its exact revision-labelled image bundle. PR images are not production artifacts. Do not deploy a draft. Separately reconcile #85, #88 and #111 with this stack rather than applying overlapping changes twice.

Operator handoff: choose exact main revision and DNS hostname; obtain that revision's trusted CI artifacts off-host; mount and validate the 20 GB disk; prepare the selected real catalogue off-host; set the release flags and expected catalogue version; run plan, deploy, verify; only open public ingress after recovery, security and real-host acceptance tests. See [production runbook](../deploy/vps/README.md), [catalogue](CATALOG_SQLITE.md), [feature rollout](VPS_ROLLOUT.md). The bundle and live catalogue are not in Git.

`release.sh` now serializes deploy/rollback and checks host RAM/disk before starting containers. Catalogue-enabled releases must specify the approved exact `CATALOG_VERSION` (including rollback). A failed verification is not a successful release: keep prior images, release settings, dataset and compatible state backup. Do not blindly retry or auto-rollback across schema changes. The lock is scoped to the production project and lives outside the checkout; do not bypass it with direct Compose commands during a release.

## P0 — real catalogue evidence

[Off-host transfer](CATALOG_TRANSFER.md) and the bounded release manifest incorporate #111. Actual authorized OpenAlex/OpenCitations exports are an operator input; synthetic QA is not production data.
