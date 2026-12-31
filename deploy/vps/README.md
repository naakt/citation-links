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

## Debian 13 production checklist

These commands target a **fresh, dedicated Debian 13 VPS** with systemd. The public configuration uses a dedicated DNS hostname and publishes IPv4 TCP ports 80 and 443. Do not use it beside an existing web server on those ports. Use the loopback proxy option above instead. Do not publish the Docker API or the internal health port. Check the provider firewall as published Docker ports can bypass host firewall rules.

1. Point an A record at the server. Remove stale AAAA records unless you have separately configured IPv6 forwarding. Permit inbound TCP 80 and 443 and keep your SSH access restricted. Allow outbound HTTPS and DNS. Caddy manages certificates after the domain resolves.
2. As root, prepare a dedicated checkout. Replace the two example values below with your hostname and a reviewed full Git commit containing both VPS changes. Use the merged main revision once available. The install script uses the [official Docker Debian repository](https://docs.docker.com/engine/install/debian/), checks for package conflicts and leaves existing installations alone. Existing hosts need Git, curl, Docker Engine, Buildx and Compose with support for `up --wait`.

```sh
apt-get update
apt-get install -y git curl ca-certificates
git clone https://github.com/naakt/citation-links.git /opt/citation-lite
cd /opt/citation-lite
DOMAIN=game.example.org
REVISION=REPLACE_WITH_REVIEWED_COMMIT
git checkout --detach "$REVISION" && sh deploy/vps/install-debian13.sh
```

3. Review the rendered configuration first. It contains no account or application secrets. Deploy from a clean checkout. Only run one release at a time.

```sh
cd /opt/citation-lite
sh deploy/vps/release.sh plan "$DOMAIN"
sh deploy/vps/release.sh deploy "$DOMAIN"
sh deploy/vps/release.sh verify "$DOMAIN"
```

4. Check the menu at the HTTPS root, start a Custom race, confirm both paper titles and the settings block, and open the explorer. Test from another network. The script checks valid public TLS, the redirect, JavaScript MIME type, dataset manifest and exclusion of statistics. A failed public check returns a nonzero exit code and leaves the new container available for diagnosis.

### Updating and rolling back

Fetch with `git fetch origin main`, inspect the intended revision, then use `git checkout --detach "$REVISION"` and repeat the plan and deploy commands. The first build of a revision pulls current upstream base tags. Subsequent deploys reuse the local image tagged with that full Git SHA. Keep the previous image until verification passes. The previous tag is printed before replacement.

```sh
docker ps --filter label=com.docker.compose.project=citation-lite
docker image ls citation-lite
docker logs --tail 100 "$(docker ps -q --filter label=com.docker.compose.project=citation-lite --filter label=com.docker.compose.service=game)"
sh deploy/vps/release.sh rollback "$DOMAIN" "$PREVIOUS_SHA"
```

Set `PREVIOUS_SHA` to the previous full image tag. Rollback requires the retained image and uses the current Compose configuration. If that changed too, check out the matching reviewed revision first. Never prune the certificate volumes during an update. Restrict access to their backups because they contain private keys. Browser-local scores and saved settings remain on each device and origin. Moving from Pages to a new hostname does not transfer them.
