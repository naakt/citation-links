# Research Race Lite container

Build from the repository root with Docker Engine and its Compose plugin. The build reuses Lite's source checks and copies only the game and published graphs into Caddy. The root redirects to the menu. The optional recorded walkthrough redirects to GitHub Pages. Guided practice runs locally.

For a local preview on a dedicated test host, run the following in one shell.

```sh
export RELEASE_TAG=preview SITE_ADDRESS=http://:8080
docker compose -f deploy/vps/compose.yaml up -d --build --wait
sh deploy/vps/check.sh http://127.0.0.1:8080
docker compose -f deploy/vps/compose.yaml down
```

The default binds are loopback only. Use HTTPS for a public hostname because the game uses Web Crypto. For a host-managed HTTPS proxy, use the loopback preview configuration as the upstream, preserve the original Host and forward the whole origin. The default application stores scores in each browser. It includes no accounts or multiplayer backend unless the optional anonymous online service is enabled. Keep certificates in the Compose volumes and out of Git. The VPS test workflow builds and checks the container without deploying it.

## Debian 13 production checklist

These commands target a **fresh, dedicated Debian 13 VPS** with systemd. The public configuration uses a dedicated DNS hostname and publishes IPv4 TCP ports 80 and 443. Do not use it beside an existing web server on those ports. Use the loopback proxy option above instead. Do not publish the Docker API or the internal health port. Check the provider firewall as published Docker ports can bypass host firewall rules.

### 1. Prepare DNS and network access

Point a dedicated hostname's A record at the VPS public IPv4 address. Leave out AAAA unless IPv6 forwarding is configured. Allow inbound TCP 80 and 443 and keep SSH restricted to your administration network. Allow outbound DNS, HTTPS and access to your configured package mirrors. Caddy uses [automatic HTTPS](https://caddyserver.com/docs/automatic-https) and stores certificates in the Compose volumes.

Run the commands below in one root shell on the VPS. Replace `game.example.org` with your own lowercase hostname, without a scheme, port or path.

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

Expect a healthy container and a successful HTTPS check. The script checks the redirect, menu, JavaScript MIME type, manifest and exclusion of dashboard files. From another network open the HTTPS root, start a Custom race, confirm both paper titles and the settings block, and open the explorer. Scores stay in each browser. Changing hostnames does not transfer saved data.

### Troubleshooting

If public verification fails, the new container may still be running. Check DNS, firewall rules, port ownership and the Caddy logs before retrying verification.

```sh
docker ps -a --filter label=com.docker.compose.project=citation-lite
CONTAINER=$(docker ps -aq --filter label=com.docker.compose.project=citation-lite --filter label=com.docker.compose.service=game)
docker logs --tail 100 "$CONTAINER"
```

If no container exists, inspect the artifact load and release-plan output first. Keep certificate volume backups private. Never remove the certificate volumes during a routine update.

### Updating and rolling back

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
