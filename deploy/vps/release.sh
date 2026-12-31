#!/bin/sh
# Run from a reviewed Git checkout. Never read shell code from a configuration file.
set -eu
cd "$(dirname "$0")/../.."
fail() { echo "$*" >&2; exit 1; }
[ "$#" -ge 2 ] || fail "Usage: sh release.sh plan|start|stop|deploy|verify|rollback game.example.org [previous-commit]"
action=$1
domain=$2
ip_origin=0
case "$domain" in
    *[!0-9.]*)
        case "$domain" in *[!a-z0-9.-]*) fail "Invalid DNS name.";; esac
        [ "${#domain}" -le 253 ] && printf '%s\n' "$domain" | grep -Eq '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$' || fail "Invalid DNS name.";;
    *)
        [ "${EDGE:-direct}" = direct ] || fail "IPv4 literals require direct hosting."
        python3 -B deploy/vps/public_hosting.py dns "$domain" "$domain" >&2
        ip_origin=1;;
esac
case "${EDGE:-direct}" in
    direct) export SITE_ADDRESS="$domain" HTTP_BIND=0.0.0.0:80 HTTPS_BIND=0.0.0.0:443;;
    tunnel) export SITE_ADDRESS=http://:8080 HTTP_BIND=127.0.0.1:8080 HTTPS_BIND=127.0.0.1:8443;;
    *) fail "EDGE must be direct or tunnel.";;
esac
RELEASE_TAG=$(git rev-parse --verify HEAD)
export RELEASE_TAG
export ONLINE_ORIGIN="https://$domain"
if [ "${ONLINE:-0}" = 1 ]; then export HOME_PATH=/online/; else export HOME_PATH=/play/; fi
export STATE_MOUNT="${STATE_MOUNT:-/srv/citation-data}"
for flag in "${ONLINE:-0}" "${CATALOG:-0}"; do
    case "$flag" in 0|1) ;; *) fail "ONLINE and CATALOG must be 0 or 1.";; esac
done
[ "${CATALOG:-0}" != 1 ] || [ "${ONLINE:-0}" = 1 ] || fail "CATALOG=1 requires ONLINE=1."
if [ "${CATALOG:-0}" = 1 ]; then
    printf '%s\n' "${CATALOG_VERSION:-}" | grep -Eq '^computer-[a-f0-9]{24}$' ||
        fail "Set CATALOG_VERSION to the exact approved edition ID (including rollback)."
fi
lock_release() {
    lockdir=${RELEASE_LOCK_DIR:-/run/citation-release}
    [ ! -L "$lockdir" ] || fail "Release lock directory must not be a symlink."
    install -d -m 0700 "$lockdir"
    [ ! -L "$lockdir/release.lock" ] || fail "Release lock must not be a symlink."
    exec 9>"$lockdir/release.lock"
    flock -n 9 || fail "Another release or catalogue operation is running."
}
preflight() {
    [ "$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)" -ge 153600 ] || fail "Less than 150 MiB available RAM."
    [ "$(df -Pk / | awk 'END{print $4}')" -ge 5242880 ] || fail "Less than 5 GiB system disk free."
    if [ "${ONLINE:-0}" = 1 ]; then
        [ "$(df -Pk "$STATE_MOUNT" | awk 'END{print $4}')" -ge 2097152 ] || fail "Less than 2 GiB attached disk free."
    fi
}
stack() {
    if [ "$ip_origin" = 1 ]; then set -- -f deploy/vps/ip-origin.yaml "$@"; fi
    if [ "${CATALOG:-0}" = 1 ]; then
        set -- -f deploy/vps/catalog.yaml "$@"
    fi
    if [ "${ONLINE:-0}" = 1 ]; then
        set -- -f deploy/vps/online.yaml -f deploy/vps/storage.yaml "$@"
    fi
    docker compose --env-file /dev/null -p citation-lite -f deploy/vps/compose.yaml "$@"
}
verify() {
    sh deploy/vps/check.sh "$ONLINE_ORIGIN" "$HOME_PATH" || return 1
    if [ "${ONLINE:-0}" = 1 ]; then
        curl -fsS --max-time 15 "$ONLINE_ORIGIN/online/me" | grep -q '"player":null' || return 1
        if [ "${CATALOG:-0}" = 1 ]; then
            curl -fsS --max-time 15 "$ONLINE_ORIGIN/online/health" |
                grep -Fq '"catalogVersion":"'"$CATALOG_VERSION"'"' || return 1
        fi
    fi
}
case "$action" in
    plan) stack config; exit 0;;
    verify) verify; exit 0;;
    stop) lock_release; stack stop; exit 0;;
    deploy|start) [ "$#" = 2 ] || fail "Deploy/start uses the checked-out revision.";;
    rollback)
        [ "$#" = 3 ] && printf '%s\n' "$3" | grep -Eq '^([a-f0-9]{40}|[a-f0-9]{64})$' || fail "Specify the full previous commit."
        RELEASE_TAG=$3;;
    *) fail "Unknown command.";;
esac
lock_release
[ -z "$(git status --porcelain --untracked-files=normal)" ] || fail "Use a clean checkout."
if [ "${ONLINE:-0}" = 1 ]; then
    mountpoint -q "$STATE_MOUNT" || fail "Mount the attached SSD at $STATE_MOUNT first."
    [ -d "$STATE_MOUNT/players" ] && [ ! -L "$STATE_MOUNT/players" ] || fail "Create the private players directory on the attached drive first."
    if [ "${CATALOG:-0}" = 1 ]; then
        [ -f "$STATE_MOUNT/catalog/citations.sqlite" ] &&
        [ ! -L "$STATE_MOUNT/catalog/citations.sqlite" ] &&
        [ ! -e "$STATE_MOUNT/catalog/citations.sqlite-wal" ] &&
        [ ! -e "$STATE_MOUNT/catalog/citations.sqlite-shm" ] &&
        [ ! -e "$STATE_MOUNT/catalog/citations.sqlite-journal" ] ||
            fail "Install a verified standalone read-only catalogue before deployment."
    fi
fi
preflight
stack config -q
docker info >/dev/null
previous=$(stack ps -q game)
if [ -n "$previous" ]; then
    echo "Previous image: $(docker inspect --format '{{.Config.Image}}' "$previous")"
fi
image="citation-lite:$RELEASE_TAG"
check_image() {
    docker image inspect "$1" >/dev/null 2>&1 ||
        fail "Missing image $1. Load the reviewed CI artifact on this VPS first; no on-host builds."
    if [ "$action" = deploy ] || [ "$action" = start ]; then
        revision=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$1")
        [ "$revision" = "$RELEASE_TAG" ] || fail "Image revision label does not match the reviewed checkout."
    fi
}
check_image "$image"
if [ "${ONLINE:-0}" = 1 ]; then
    check_image "citation-online:$RELEASE_TAG"
fi
echo "Starting $image"
stack up -d --no-build --pull never --wait --wait-timeout 90
[ "$action" != start ] || exit 0
# Allow time for DNS and certificate issuance, but report failure to automation.
attempt=1
until verify; do
    [ "$attempt" -lt 12 ] || fail "Public verification failed. Check DNS, firewall and Compose logs before retry or rollback."
    sleep 5
    attempt=$((attempt+1))
done
