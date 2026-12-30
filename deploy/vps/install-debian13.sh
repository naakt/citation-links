#!/bin/sh
# Fresh Debian 13 hosts only. Never remove existing packages or replace local apt configuration.
set -eu
fail() { echo "$*" >&2; exit 1; }
[ "$(id -u)" = 0 ] || fail "Run as root on the VPS."
. /etc/os-release
[ "$ID" = debian ] && [ "$VERSION_ID" = 13 ] || fail "Requires Debian 13."
if command -v docker >/dev/null 2>&1; then
    docker compose version
    docker info >/dev/null
    echo "Docker already installed. No changes made."
    exit 0
fi
for pkg in docker.io docker-compose docker-doc podman-docker containerd runc; do
    if dpkg-query -W -f='${Status}' "$pkg" 2>/dev/null | grep -q 'install ok installed'; then
        fail "Review existing $pkg before installing Docker CE."
    fi
done
key=/etc/apt/keyrings/docker.asc
sourcefile=/etc/apt/sources.list.d/docker.sources
for file in "$key" "$sourcefile" /etc/apt/sources.list.d/docker.list; do
    [ ! -e "$file" ] || fail "Review existing $file before continuing."
done
apt-get update
apt-get install -y --no-remove ca-certificates curl git
install -d -m 0755 /etc/apt/keyrings
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL --retry 3 https://download.docker.com/linux/debian/gpg -o "$tmp/docker.asc"
install -m 0644 "$tmp/docker.asc" "$key"
cat > "$tmp/docker.sources" <<SOURCES
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: trixie
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: $key
SOURCES
install -m 0644 "$tmp/docker.sources" "$sourcefile"
apt-get update
apt-get install -y --no-remove docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
docker compose version
docker info >/dev/null
