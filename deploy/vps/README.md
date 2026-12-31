# Research Race Lite container

Build from the repository root with Docker Engine and its Compose plugin. The build reuses Lite's source checks and copies only the game and published graphs into Caddy. The root redirects to the menu. The optional recorded walkthrough redirects to GitHub Pages. Guided practice runs locally.

For a local preview on a dedicated test host, run the following in one shell.

```sh
export RELEASE_TAG=preview SITE_ADDRESS=http://:8080
docker compose -f deploy/vps/compose.yaml up -d --build --wait
sh deploy/vps/check.sh http://127.0.0.1:8080
docker compose -f deploy/vps/compose.yaml down
```

The default binds are loopback only. Use HTTPS for a public hostname because the game uses Web Crypto. For a host-managed HTTPS proxy, use the loopback preview configuration as the upstream, preserve the original Host and forward the whole origin. The application stores scores in each browser. It includes no accounts, multiplayer backend or VPS dashboard. Keep certificates in the Compose volumes and out of Git. The VPS test workflow builds and checks the container without deploying it.

For an alternative DigitalOcean edge-protected design, see [Cloudflare Free priorities and SSH-preserving rollout](CLOUDFLARE.md). This is a proposal, not a configured deployment profile. The steps below still publish direct HTTPS on 80/443; do not apply them unchanged to a tunnel-only origin.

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

The first production candidate below is the merged #76 and #77 revision. Start with an unused directory. Stop if any command fails.

```sh
git clone https://github.com/naakt/citation-links.git /opt/citation-lite
cd /opt/citation-lite
REVISION=f4ca09673aa780394a1c61ed73f6771958bc0a1fd0a6ef242105daab3cd435d6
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

### 4. Deploy and verify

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

If no container exists, inspect the build output first. Keep certificate volume backups private. Never remove the certificate volumes during a routine update.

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

Record the full previous tag outside the checkout. Review the fetched revision, then use `git checkout --detach FETCH_HEAD` and repeat the plan, deploy and verify steps. The first build pulls current base image tags. Repeated deploys of the same revision reuse its local image.

For rollback, set `PREVIOUS_SHA` to the recorded full tag if the shell has changed. Check out the matching Compose configuration and use the retained image.

```sh
docker image inspect "citation-lite:$PREVIOUS_SHA" >/dev/null &&
git checkout --detach "$PREVIOUS_SHA" &&
sh deploy/vps/release.sh rollback "$DOMAIN" "$PREVIOUS_SHA"
```

Rollback does not rebuild or pull a missing image. On first installation there is no previous release to restore.
