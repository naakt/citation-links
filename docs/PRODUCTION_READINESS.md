# Production readiness — reviewed deployment series

**Hardware envelope (all phases): Debian 13, 1 vCPU, 1 GiB RAM, 25 GB system SSD plus 20 GB attached SSD.** Caddy 128 MiB, Node/SQLite 448 MiB (128 MiB V8 old-space), 64 PIDs each, no container swap. No on-host builds, ingestion, additional DB or monitoring daemon. Keep at least 150 MiB available RAM, 5 GiB system free and 2 GiB attached free. Initial acceptance: 20 active clients, p95 <= 500 ms, zero OOM/restarts. An actual VPS test is still required.

## Review and release gate (P0)

This stack builds on #113 (and #101–#112 dependencies). Do not merge the original superseded VPS or catalogue branches in addition to the integrated stack. Reconcile concurrent main edits; review and land the stack in dependency order, preserving ancestor ancestry or retargeting the next PR. All PRs are drafts, no auto-merge. Main CI must pass before use of its exact revision-labelled image bundle. PR images are not production artifacts. Do not deploy a draft. Separately reconcile #85, #88 and #111 with this stack rather than applying overlapping changes twice.

Operator handoff: choose exact main revision and DNS hostname; obtain that revision's trusted CI artifacts off-host; mount and validate the 20 GB disk; prepare the selected real catalogue off-host; set the release flags and expected catalogue version; run plan, deploy, verify; only open public ingress after recovery, security and real-host acceptance tests. See [production runbook](../deploy/vps/README.md), [catalogue](CATALOG_SQLITE.md), [feature rollout](VPS_ROLLOUT.md). The bundle and live catalogue are not in Git.

`release.sh` now serializes deploy/rollback and checks host RAM/disk before starting containers. Catalogue-enabled releases must specify the approved exact `CATALOG_VERSION` (including rollback). A failed verification is not a successful release: keep prior images, release settings, dataset and compatible state backup. Do not blindly retry or auto-rollback across schema changes. The lock is scoped to the production project and lives outside the checkout; do not bypass it with direct Compose commands during a release.

## P0 — real catalogue evidence

[Off-host transfer](CATALOG_TRANSFER.md) and the bounded release manifest incorporate #111. Actual authorized OpenAlex/OpenCitations exports are an operator input; synthetic QA is not production data.

## P0 — mount-ordered boot and recovery

The online production override uses a bounded on-failure restart, not Docker's unconditional host-reboot startup. Install `citation-game.service` only after a successful manual deployment and a verified persistent mount at /srv/citation-data. The unit checks the mount, requires it and stops with it; it reuses the approved local images. Public DNS/ACME verification is intentionally separate from boot. Test cold reboot, missing attached volume, and recovery before opening traffic. Custom mount locations require updating the mount unit dependency and environment consistently. The GitHub Pages Lite deployment is unaffected.

## P0 — SSH-preserving hardening

[Guard procedures](../deploy/vps/HARDENING.md) integrate #85. No unattended firewall, SSH, key or account change. Run the timed trial with existing provider console and both independent human and agent SSH paths; confirm only after external HTTPS and SSH checks. The disposable CI network test never uses the host network.

## P0 — direct public HTTPS launch first

Use the [public hosting runbook](../deploy/vps/PUBLIC_HOSTING.md) with EDGE=direct and the explicitly selected edition. After controlled ingress and the SSH-preserving trial, verify the expected public IPv4, normal HTTP-to-HTTPS redirect, trusted TLS, correct game/edition, anonymous read-only session endpoint, privacy contact and exclusion of private routes from an independent network. Complete the real-host resource, recovery and security acceptance gates before sharing the URL. No Cloudflare service, token or account is required; the next phase is optional. Public DNS and actual VPS reachability must be verified by the operator.

## P1 — Cloudflare optional loopback profile

[Cloudflare ingress and cache plan](../deploy/vps/CLOUDFLARE.md) incorporates #88. Explicit EDGE=tunnel keeps both origin ports loopback-only while API Origin remains HTTPS. Existing client-address limits conservatively aggregate tunnel peers: verify multi-player performance and cloudflared RSS before public cutover. No automatic DNS, credentials, SSH or provider firewall changes.

## P1 — monitoring and alerts

Five-minute one-shot systemd timer checks public verification, local resource thresholds, expected running services and last completed backup within 36 hours. Local journal alerts need an operator-configured independent off-host uptime and notification path before public launch; no daemon or public metrics route.

## P1 — off-site disaster recovery

Backup wrapper serializes with releases, records running revision, and produces native WAL-consistent snapshots. Restore-check validates trusted checksum/current compatible schema into a new private stage, never touches live data. The test restores a committed guest/race; actual encrypted off-site storage, retention policy and recovery drill remain operator acceptance gates.

## P1 — user-facing full edition

Explicit ONLINE=1 production releases redirect / to /online/; static-only deployments still redirect to /play/. Both Lite practice and standalone Pages remain available. Release verification and mobile/desktop browser smoke check the expected entry point. Roll back using matching checkout and profile; older online images may still redirect to /play/.

## P1 — player privacy and anonymous deletion

Online privacy page describes identity, expiry, rankings and backups. Cookie-authenticated exact-origin self-deletion removes only that guest from live state, resets leaderboard cache and clears cookie. No new account or user-entered identity/contact data. Set PUBLIC_PRIVACY_CONTACT_URL to a real HTTPS operator contact page; review actual log/backup retention and notice before launch. Existing backups require policy-controlled retention, not silent promises of instant erasure.

## P2 — catalogue lifecycle and rollback

Offline release manifests and atomic stopped-service promotion preserve the prior catalogue slot and exact edition, fail closed for hash mismatch or insufficient space, and avoid in-place mutation. Test the actual content, drain sessions, retain off-host copies, review a periodic candidate edition; never ingest on the VPS.

## P2 — extended acceptance and public launch decision

PR CI retains 45-second 5/10/20-player one-CPU synthetic tests. A manually selected soak input on the reviewed workflow runs one 900-second 20-client stage on a disposable container project (35-minute runner timeout). LOAD_STAGES=20 LOAD_SECONDS=900 supports the same off-host test, never public traffic. Browser QA includes root route, anonymous privacy deletion, mobile citations, reload, queue and explorer. Require actual Debian VPS separate staged prebuilt test, 15–30 minutes, real catalogue, HTTP p95 <=500 ms, 150 MiB available RAM, 5/2 GiB free disk, zero OOM/restarts/sustained swap; record baseline and post-reboot retention. Security checks: independent human+agent SSH, no public API/Docker/admin listener, cookie/origin protections and proxy/cache configuration. Confirm backup/restore and external alerts; do not launch if any gate fails. Stage /play/ independently, keep Pages unaffected.

### Measured local integration QA (synthetic only)

Final local implementation: 124 combined Node tests, 27 Lite Python tests, 8 catalogue Python tests, 6 nonprivileged firewall tests; tracked-file policy, Pages asset/dataset validation, module/shell syntax, mock release/artifact/backup/freshness/promotion tests, and native WAL snapshot/recovery passed. A 100,000-paper / 1,000,000-edge synthetic indexed database (37,797,888 bytes) with 5,000/35,000 active edition passed whole-file manifest verification with explicit synthetic QA flag, and was rejected without that flag. No real provider corpus was fabricated or deployed.

With single logical CPU affinity and 128 MiB Node old-space, a 120.08s 20-client actual HTTP load against the same synthetic catalogue made 949 requests, 688 legal moves, completed 90 races and 21 anonymous duels. p95 116.08 ms, max 161.44 ms, peak sampled API RSS 90.14 MiB, mean sampled API CPU 1.57%, peak 10.22%. This is API process sampling, not total VPS memory, real network, Caddy, cloudflared or guaranteed public capacity. Run the optional 15-minute container soak and actual rented-host acceptance before approving public traffic.
