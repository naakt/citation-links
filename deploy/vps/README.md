# Research Race VPS deployment

The Caddy image serves the static game assembled off-host from `lite/` and `shared/`. The Node image packages the Online server and UI from `online/` with its named shared dependencies. The Online image includes the browser modules in `online/ui/`, including the lobby entry point, race UI and API client, and the server modules in `online/`. Caddy serves the shared citation renderer from `/play/`. The release artifact contains both images tagged with the reviewed Git revision. The production profile is selected through the host environment.


Build from the repository root with Docker Engine and its Compose plugin. The build reuses Lite's source checks and copies only the game and published graphs into Caddy. The root redirects to the menu. The optional recorded walkthrough redirects to GitHub Pages. Guided practice runs locally.

For a local preview on a dedicated test host, run the following in one shell.

```sh
export RELEASE_TAG=preview SITE_ADDRESS=http://:8080
docker compose -f deploy/vps/compose.yaml up -d --build --wait
sh deploy/vps/check.sh http://127.0.0.1:8080
docker compose -f deploy/vps/compose.yaml down
```

The default binds are loopback only. Use HTTPS for a public hostname because the game uses Web Crypto. For a host-managed HTTPS proxy, use the loopback preview configuration as the upstream, preserve the original Host and forward the whole origin. The default application stores scores in each browser. It includes no accounts or multiplayer backend unless the optional anonymous online service is enabled. Keep certificates in the Compose volumes and out of Git. The VPS test workflow builds and checks the container without deploying it.

## Direct public hosting first

[Public hosting launch and independent verification](PUBLIC_HOSTING.md) is the initial production route. No Cloudflare account, proxy, tunnel or daemon is needed. Complete the applicable security, recovery and real-host acceptance gates before inviting players. Cloudflare is an optional later cutover.

## Debian 13 production checklist

These commands target a **fresh, dedicated Debian 13 VPS** with systemd. The public configuration publishes IPv4 TCP ports 80 and 443 for a dedicated DNS hostname or the assigned public IPv4. Do not use it beside an existing web server on those ports. Use the loopback proxy option above instead. Do not publish the Docker API or the internal health port. Check the provider firewall as published Docker ports can bypass host firewall rules.

### 1. Prepare DNS and network access

For a DNS hostname, point its A record at the VPS public IPv4 address. Leave out AAAA for the current IPv4-only direct launch; the public-first verification fails if the resolver returns IPv6 or an unexpected IPv4 address. Allow inbound TCP 80 and 443 and keep SSH restricted to your administration network. Allow outbound DNS, HTTPS and access to your configured package mirrors. Caddy uses [automatic HTTPS](https://caddyserver.com/docs/automatic-https) and stores certificates in the Compose volumes.

Run the commands below in one root shell on the VPS. Replace `game.example.org` with your lowercase hostname or assigned public IPv4, without a scheme, port or path. The [IP-only release instructions](PUBLIC_HOSTING.md) cover certificate renewal and verification.

```sh
DOMAIN=game.example.org
cat /etc/os-release
apt-get update
apt-get install -y git curl ca-certificates iproute2
getent ahostsv4 "$DOMAIN"
ss -ltn '( sport = :80 or sport = :443 )'
```

Confirm Debian 13, the correct IPv4 address and no existing listeners on those ports. If another proxy owns them, stop here and use the loopback option above.

### 2. Check out the combined release

Start with an unused directory. Choose the exact reviewed main commit whose VPS image-artifact workflow succeeded. Stop if any command fails.

```sh
git clone https://github.com/naakt/citation-links.git /opt/citation-lite
cd /opt/citation-lite
REVISION=REPLACE_WITH_REVIEWED_MAIN_COMMIT
git checkout --detach "$REVISION"
git rev-parse HEAD
git status --short
```

The displayed revision must match and the status must be empty. Use a separate root-owned checkout, since deployment runs code from it as root.

Before planning a combined release, export the same approved profile used by the running service. Prepare the [attached state mount](#prepare-attached-ssd-before-online-deployment) for `ONLINE=1`. For an external edition, also use `CATALOG=1` and the approved [catalogue version](#optional-full-scholarly-catalogue). The default without these variables is the static Lite profile.

### 3. Install Docker and inspect the plan

The installation script uses the [official Docker Debian repository](https://docs.docker.com/engine/install/debian/) on fresh hosts. It stops on conflicting packages or apt files. If Docker already exists, confirm the daemon, Buildx and a Compose plugin with `up --wait` support are available.

```sh
sh deploy/vps/install-debian13.sh
docker buildx version
docker compose version
sh deploy/vps/release.sh plan "$DOMAIN"
```

Check the hostname, image tag and port mappings (80 to 8080 and 443 to 8443). The plan does not start containers. Keep credentials, backups and manual data exports outside the checkout.

### 4. Load prebuilt images, deploy and verify

On a separate machine, obtain the artifact named `vps-images-$REVISION` from the successful **main** VPS workflow run; verify the run SHA and source branch. Transfer the extracted three files (images.tar.gz, SHA256SUMS, REVISION) securely to the VPS outside the checkout, for example /srv/citation-release. The archive is integrity-checked and both image revision labels must match the checkout; checksums alone do not authenticate an untrusted artifact. Build off-host via package-images.sh if CI is unavailable. Use the same CPU architecture as the VPS (the hosted runner builds amd64 by default). No production container is started by CI. PR workflows only test and do not produce production artifacts.

```sh
sh deploy/vps/load-images.sh /srv/citation-release
```

The deploy command never builds or pulls images on the VPS. Remove the transferred archive after verification and retain current and previous image only. Never prune live volumes.


```sh
sh deploy/vps/release.sh deploy "$DOMAIN"
sh deploy/vps/release.sh verify "$DOMAIN"
docker ps --filter label=com.docker.compose.project=citation-lite
```

The static profile verifies the root redirect to `/play/`, the shared menu, manifest, JavaScript MIME type and excluded files. For the combined service, use the Online profile and attached state mount described below for every release command, including verification. The Online checks also read the Solo, Multiplayer and Custom pages and the browser race module. They do not create a player or start a race.

After the combined release, open Online Play from the shared menu and start a Solo race. Follow a citation, switch views, and reload to confirm the same race resumes. Check desktop and phone layouts in the browser suite on a disposable stack. Online scores and rooms use the mounted server database. Lite scores use browser storage.

### Troubleshooting

If public verification fails, the new container may still be running. Check DNS, firewall rules, port ownership and the Caddy logs before retrying verification.

```sh
docker ps -a --filter label=com.docker.compose.project=citation-lite
CONTAINER=$(docker ps -aq --filter label=com.docker.compose.project=citation-lite --filter label=com.docker.compose.service=game)
docker logs --tail 100 "$CONTAINER"
```

If no container exists, inspect the artifact load and release-plan output first. Keep certificate volume backups private. Never remove the certificate volumes during a routine update.

### Updating and rolling back

Online release verification checks the complete anonymous identity response. With an attached catalogue it also requires a healthy response naming the approved edition. Both API reads have a 15-second timeout and a one-MiB download limit.

Run only one deployment at a time. In the same checkout, save the running image tag before upgrading. Keep that local image until the new release passes verification.

```sh
CONTAINER=$(docker ps -q --filter label=com.docker.compose.project=citation-lite --filter label=com.docker.compose.service=game)
PREVIOUS_IMAGE=$(docker inspect --format '{{.Config.Image}}' "$CONTAINER")
PREVIOUS_SHA=${PREVIOUS_IMAGE#citation-lite:}
printf '%s\n' "$PREVIOUS_SHA"
git fetch origin main
git log -1 --oneline FETCH_HEAD
```

Record the full previous tag outside the checkout. Review the fetched revision, then use `git checkout --detach FETCH_HEAD` and repeat the plan, deploy and verify steps. Load the matching reviewed artifact before deployment. Repeated deploys reuse the exact local image.

For rollback, set `PREVIOUS_SHA` to the recorded full tag if the shell has changed. Check out the matching Compose configuration and use the retained image.

```sh
docker image inspect "citation-lite:$PREVIOUS_SHA" >/dev/null &&
git checkout --detach "$PREVIOUS_SHA" &&
sh deploy/vps/release.sh rollback "$DOMAIN" "$PREVIOUS_SHA"
```

Rollback does not rebuild or pull a missing image. On first installation there is no previous release to restore.

## Minimum supported VPS target (initial acceptance profile)

Debian 13, 1 vCPU, 1 GiB RAM, 25 GB system SSD and a separate 20 GB attached SSD. Keep Docker, Caddy, images and logs on the system disk; do not ingest large academic datasets here. The default Caddy limit is 128 MiB and the optional Node/SQLite service limit is 448 MiB (128 MiB V8 old-space, not total RSS). Combined container limits leave approximately 448 MiB on a true 1 GiB host for Debian, Docker, file cache and overhead. Each service has a 64 PID limit, bounded rotating logs and no container swap allowance. CPU shares are relative priorities, not reserved cores. A provider-supported 1–2 GiB emergency host swap file is optional; sustained swap is a failed load test. Verify available memory and CPU with `free -h`, `docker stats --no-stream`, `vmstat 1` and `df -h`. Keep at least 5 GB of system disk free; keep only active and previous reviewed release images.

### Prepare attached SSD before online deployment

Use the provider's instructions to identify and mount the existing filesystem by UUID at `/srv/citation-data` (or set `STATE_MOUNT` consistently). Do not format a drive containing data. Configure a persistent mount in /etc/fstab; verify after a reboot, and order the deployment after the filesystem is mounted. On a fresh empty mount:

```sh
export ONLINE=1 STATE_MOUNT=/srv/citation-data
mountpoint -q "$STATE_MOUNT" || exit 1
install -d -m 0700 -o 1000 -g 1000 "$STATE_MOUNT/players"
sh deploy/vps/release.sh plan "$DOMAIN"
```

Check the bind source is the mounted disk and target is /state. The production release script refuses deploy or rollback if the SSD is unmounted or the directory is absent. Compose will not silently create the bind directory. The image runs as UID/GID 1000. The optional online service's local test profile uses the disposable named volume; never assume existing named-volume data migrates automatically. Stop the service and make a backup before moving an existing **compatible** anonymous SQLite database and WAL/SHM together, then restore ownership. Do not mount player data in Caddy. See [online limits and privacy](../../online/README.md).


## Resource-constrained acceptance tests

Do not load-test a live public server or reuse player cookies/data. Run from a disposable checkout with Docker Engine, Compose v2, Node 24 and curl:

```sh
LOAD_SECONDS=45 sh deploy/vps/test.sh
```

The test brings up loopback-only Caddy and Node/SQLite, pins both containers to one shared allowed logical CPU using the test-only qa-resources.yaml override, asserts 128 MiB and 448 MiB hard memory/swap limits, drives 5, 10 and 20 synthetic concurrent clients through real HTTP (a mixture of solo and automatically paired races), verifies completed moves and rank ordering, and requires p95 response latency no greater than 500 ms, no container restart or OOM kill. The driver runs outside the two containers. The test also prints runtime memory, CPU and, when available, cgroup peak memory/oom counters. GitHub CI installs Chromium and adds mobile/desktop online queue, reload, race ownership, leaderboard and Lite isolation smoke tests on loopback HTTPS (a test-only internal Caddy certificate). Those tests are separate from the Pages browser regression suite. The host runner itself is not a 1 GiB VPS.

Without Docker, an isolated Node-only check uses a real file-backed SQLite database, live local HTTP and a single logical CPU with a 128 MiB V8 old-generation heap cap. On Linux, replace 0 with a CPU allowed by `taskset -pc $$`:

```sh
LOAD_SECONDS=45 taskset -c 0 node online/test/load-local.mjs
```

It prints per-stage requests, moves, completions, duels and p95 latency plus peak sampled Node RSS and CPU. The synthetic driver shares this CPU in the local test. The RSS check is an observed process limit, not a Linux cgroup memory restriction. It does not measure Caddy, Debian, Docker, real network or whole-host memory. On the first local 20-second-per-stage run, 5/10/20 clients completed 7/14/26 races respectively; p95 time to response headers was approximately 40/45/93 ms, sampled peak Node RSS 52 MiB. This is a preliminary synthetic baseline, not a production capacity claim. The subsequent local 30-second-per-stage run measured full JSON processing, with 62/132/242 requests, 35/78/133 legal moves, 9/23/36 completed races and p95 of 33.23/51.28/146.73 ms for 5/10/20 clients. Peak sampled Node RSS was 51.44 MiB (mean sampled CPU 1.10%, peak 7.94% of one logical CPU). Both local runs exited successfully. Docker and the Chromium executable were absent in the local executor. The initial GitHub Actions one-CPU container run passed all 45-second load stages: 93/193/363 requests, 18/34/59 completed races, p95 16.12/25.13/41.87 ms and cgroup peaks 21.3 MiB Caddy / 31.0 MiB Node, zero OOM events and zero restarts. Its browser check on plain loopback HTTP failed to initialize the anonymous identity; an initial IP-address TLS fixture then failed to establish TLS. Browser QA now uses localhost with SNI and an explicit test-only internal Caddy TLS issuer, before the longer load check. The client explicitly uses same-origin fetch and referrer policy without relaxing server Origin or cookie checks. Review the rerun before accepting the stack. On the rented VPS, reserve at least 150 MiB available host RAM, 5 GB free system disk, and no sustained swap; run 15–30 minutes of realistic activity in a separate disposable deployment. Start with a small invite-only beta and 20-player acceptance target. Record `free -h`, `vmstat 1`, `df -h`, `docker stats --no-stream`, SQLite/WAL size, responsiveness and restart counts. Do not raise hard admission ceilings until the real host passes the test.

The API deliberately uses bounded, foreground-only queue lease requests and low-frequency standings polling rather than opening a persistent WebSocket/SSE connection to every browser. This keeps connection lifetime, endpoint count and resource accounting simple on the 1 GiB host. Revisit event-driven updates only if measured polling overhead justifies another transport. If a reverse proxy such as Cloudflare is added, verify trusted client-IP handling first: never accept arbitrary client-supplied forwarding headers or expose the internal Node port.


## SQLite backup and recovery

Before rolling out the active-race index, back up the player database and test startup on a disposable restore. The first startup builds `race_deadlines` over running races. Allow space and time for a scan of existing race JSON. Run the staging start and move tests, then check SQLite integrity and WAL growth before production. An older image can ignore the additional index. No public dataset or score migration is needed.

Backups contain temporary player identities (token hashes), ranks and race routes and must be treated as private. They are never published, checked into Git or served by Caddy. The native SQLite backup API copies committed pages including WAL contents while races remain available; the helper verifies SQLite quick_check and foreign keys before producing a snapshot. It uses a short-lived second Node process with a 64 MiB old-space cap under the existing container memory limit, not a new server. Run in a low-traffic window and monitor resource usage. The host wrapper refuses an unmounted disk or wrong container mount, streams the snapshot through the non-root container into a private root-controlled directory, writes a SHA-256 checksum, and retains roughly seven days of local snapshots after a successful backup.

```sh
export STATE_MOUNT=/srv/citation-data
sh deploy/vps/backup-state.sh
sh deploy/vps/health-report.sh
```

The mount and root backup directory must be administrator-controlled; the players subdirectory is owned by UID/GID 1000. Keep completed snapshots on the private attached disk, and transfer encrypted copies to an independent off-site location using your existing trusted backup service. A copy on a second SSD attached to the same VPS is not a disaster-recovery backup. Do not copy cookie/token values, logs or credentials into the repository. Review backups and deletion retention before inviting players. The local timer does not configure off-site storage.

Optional daily systemd automation (adjust the reviewed checkout path, STATE_MOUNT, mount dependency and low-traffic schedule in the files if needed; use the actual paths on your VPS):

```sh
install -m 0644 deploy/vps/citation-backup.service /etc/systemd/system/
install -m 0644 deploy/vps/citation-backup.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now citation-backup.timer
systemctl list-timers citation-backup.timer
journalctl -u citation-backup.service --no-pager -n 50
```

To recover, arrange a maintenance window, record the current reviewed revision and stop the optional online container using the same Compose project/config files. Check the chosen backup checksum from its trusted directory (`sha256sum -c <snapshot>.sqlite.sha256`), its date, release/schema compatibility, and verify that the attached SSD is mounted. Move the entire current players directory (including WAL/SHM) to a private quarantine directory on the same filesystem; do **not** overwrite the existing live database or delete the only copy. Create an empty /state bind source with UID/GID 1000, install the verified snapshot as online.sqlite with mode 0600 and that ownership, then restart using the matching reviewed image and production config. A restored snapshot is a point-in-time state: later runs may be lost, stale waiting leases expire, and guests whose tokens were not present at snapshot time get a new title. Test on a disposable recovery stack before production restoration; confirm server health, a known anonymous cookie/score if available, solo/queue behavior and Lite. Retain the quarantine until verification and securely dispose of it according to the retention policy. No automated destructive restore is provided.

### Lightweight monitoring

Run health-report.sh locally on the VPS (or via operator monitoring/SSH). It checks available RAM (150 MiB threshold), free root SSD (5 GiB) and attached disk (2 GiB), mount status, SQLite/WAL size, container restarts/OOM flags, and current Docker memory/CPU stats. It is not a public metrics endpoint or a replacement for sustained load testing. Review timer failures and off-site recovery periodically; avoid adding an always-on monitoring stack to the 1 GiB host unless measurements show room.

## Rollout compatibility

The custom-race release contains an additive `results.ranked` migration. Take and verify the existing online SQLite live backup before first start. The old server inserts positional result columns, so rolling back to an older server requires restoring the matching pre-upgrade database backup (any races since that backup will be lost). Do not roll back blindly on a migrated volume.

## Scholarly catalogue ingestion (off-host only)

Use the [offline preparation guide](../../docs/CATALOG_INGESTION.md). Do not place raw provider dumps, normalization jobs or credentials on the 1 GiB VPS.

## Optional full scholarly catalogue

Build the SQLite catalogue on a workstation using [catalogue storage and QA](../../docs/CATALOG_SQLITE.md). Install the checked standalone file in the administrator-owned attached SSD catalogue directory and enable `ONLINE=1 CATALOG=1 CATALOG_VERSION=<approved-edition>` for plan/deploy/verify/rollback as appropriate. Do not mount it into Caddy, include it in player backups, or build it on the VPS.

See the [production readiness review and release gate](../../docs/PRODUCTION_READINESS.md). Use one release at a time; the release lock and host headroom checks fail closed. Set the exact approved CATALOG_VERSION before checking a catalogue-enabled release.

### Production boot activation (online)

After staging and verifying the real attached mount and successful manual deployment, copy `production.env.example` to /etc/citation-game/production.env (root-owned mode 0600); set the actual hostname and approved catalogueVersion. For bundled-only online set CATALOG=0. The sample unit is specifically for /srv/citation-data and /opt/citation-lite: adjust all paths and the escaped mount unit for a different installation. Do not rely on Docker's previous restart policy: re-create the online service under the reviewed storage override first. Validate `systemd-analyze verify deploy/vps/citation-game.service`, install it into /etc/systemd/system/, reload systemd, then enable/start it during a maintenance window. Test reboot and deliberate missing-volume recovery on a disposable host, not a live game. Boot uses `release.sh start` (local readiness); manually run `release.sh verify` with the same settings or the monitor. Do not persist a profile that has not passed verification. Disable the service before changing the checkout or performing a managed rollback; never stop or detach the live volume without draining.

Before public ingress, review and trial [SSH-preserving host hardening](HARDENING.md); do not change existing SSH keys or admin access. The trial is a separate operator action, never invoked by deployment.

Optional [Cloudflare Tunnel profile](CLOUDFLARE.md): set EDGE=tunnel in the same root-owned settings for every command and boot; test the external HTTPS origin before changing provider firewall or DNS. No Cloudflare service or credentials are provisioned by this repo.

### Optional production monitoring

Install citation-monitor.service, citation-monitor.timer and citation-alert@.service in /etc/systemd/system after a verified deploy; use the same root-owned production.env. Enable the timer after the first successful backup. It checks public TLS/release version, expected containers, RAM/disk, and backup freshness every five minutes and writes failures to the system journal using the alert unit (no additional daemon). Configure an independent off-host uptime probe to /online/health (or /play/ for Lite) with a 10–15s timeout and alert on unreachable/wrong edition; forward daemon.err citation-alert events to the operator’s existing alert destination. No external alert account is provisioned. Verify a test failure reaches a real human; do not rely solely on on-host alerts during total VPS outage.

### Off-site recovery rehearsal

Every new snapshot records its exact running image revision beside its checksum. Independently record the active catalogue version/manifest and encrypted off-site backup location. Pull only completed snapshot + .sha256 + .revision via the existing verified SSH path to a separate trusted workstation; encrypt at rest with the operator’s existing encrypted backup service, protect keys independently, and test retrieval. Do not copy raw player DB/WAL from a live container or put private files in Git. On a disposable Node 24 workstation run `node online/restore-check.mjs /private/snapshot.sqlite /private/new-stage-dir TRUSTED_SHA256` using the matching reviewed release. It verifies hash, schema, integrity, foreign keys and copies into a fresh 0700 directory only. No live overwrite or network transfer is performed. Confirm the recorded revision, catalogue and compatible schema, rehearse the existing documented recovery with a disposable project; measure RTO/RPO. Retain the previous snapshot and release off-host. Schedule periodic recovery tests and verify encrypted off-site copies, not just local backups.

The public root directs players to /play/. When ONLINE=1 the Online Play choice opens the same-origin /online/ lobby. Match the previous checkout and profile during rollback; older images may use the previous Lite root redirect.

### Extended acceptance before public traffic

Run the VPS workflow manually with soak=true for a 15-minute 20-client disposable benchmark, or on an off-host test runner use LOAD_STAGES=20 LOAD_SECONDS=900 RUN_ONLINE_BROWSER=1 QA_CATALOG=1 sh deploy/vps/test.sh. Never run this build/ingestion workflow on the 1 GiB VPS or point the load driver at the public game. On the rental host, after installing the reviewed prebuilt images and real edition, arrange a separate maintenance/staging project with loopback-only HTTP and separate state, and run a matched-edition driver from a separate test machine over an existing authorized SSH port-forward to the staging listener. Keep actual host metrics, p95, completion/duel counts, memory/disk/swap and restart evidence. Reboot and repeat live HTTPS and anonymous reconnect checks; require independent SSH, recovery and alerts. No public staging load or production player data.

The online overlay enables the five-minute ranked race shortcut and the **Explore Online papers** link on the shared main menu. An existing guest can resume an active race or room. Static Pages and local-only deployments keep the local menu.

For Online releases both verifiers require healthy catalogue data. With `CATALOG=0` they compare the reported version with the active bundled arXiv edition in the checked-out manifest. With `CATALOG=1` they use the approved external version.
