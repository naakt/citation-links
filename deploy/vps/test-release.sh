#!/bin/sh
# Check the actual public Compose model without binding ports or contacting an ACME server.
set -eu
cd "$(dirname "$0")/../.."
sh -n deploy/vps/install-debian13.sh
sh -n deploy/vps/release.sh
if [ "${MOCK_ONLY:-0}" != 1 ]; then
plan=$(sh deploy/vps/release.sh plan game.example.org)
printf '%s\n' "$plan" | grep -q 'SITE_ADDRESS: game.example.org'
printf '%s\n' "$plan" | grep -q 'HOME_PATH: /play/'
printf '%s\n' "$plan" | grep -q 'target: 8443'
printf '%s\n' "$plan" | grep -q 'target: 8080'
printf '%s\n' "$plan" | grep -q 'host_ip: 0.0.0.0'
printf '%s\n' "$plan" | grep -Eq 'published: "80"'
printf '%s\n' "$plan" | grep -Eq 'published: "443"'
ip_plan=$(sh deploy/vps/release.sh plan 8.8.8.8)
printf '%s\n' "$ip_plan" | grep -q 'SITE_ADDRESS: 8.8.8.8'
for mount in /etc/caddy/global/ip.caddy /etc/caddy/sites/ip-http.caddy /etc/caddy/online/ip-tls.caddy; do
    printf '%s\n' "$ip_plan" | grep -Fq "$mount"
done
if EDGE=tunnel sh deploy/vps/release.sh plan 8.8.8.8 >/dev/null 2>&1; then exit 1; fi
online_plan=$(ONLINE=1 STATE_MOUNT=/srv/citation-test sh deploy/vps/release.sh plan game.example.org)
printf '%s\n' "$online_plan" | grep -q '/srv/citation-test/players'
printf '%s\n' "$online_plan" | grep -q 'HOME_PATH: /play/'
printf '%s\n' "$online_plan" | grep -q 'target: /state'
printf '%s\n' "$online_plan" | grep -q 'restart: on-failure:3'
catalog_plan=$(ONLINE=1 CATALOG=1 CATALOG_VERSION=computer-0123456789abcdef01234567 STATE_MOUNT=/srv/citation-test sh deploy/vps/release.sh plan game.example.org)
printf '%s\n' "$catalog_plan" | grep -q '/srv/citation-test/catalog'
printf '%s\n' "$catalog_plan" | grep -q 'target: /catalog'
printf '%s\n' "$catalog_plan" | grep -q 'read_only: true'
printf '%s\n' "$catalog_plan" | grep -q 'CITATION_CATALOG: /catalog/citations.sqlite'
tunnel_plan=$(EDGE=tunnel sh deploy/vps/release.sh plan game.example.org)
printf '%s\n' "$tunnel_plan" | grep -q 'SITE_ADDRESS: http://:8080'
printf '%s\n' "$tunnel_plan" | grep -q 'host_ip: 127.0.0.1'
if printf '%s\n' "$tunnel_plan" | grep -q 'host_ip: 0.0.0.0'; then exit 1; fi
if EDGE=bad sh deploy/vps/release.sh plan game.example.org >/dev/null 2>&1; then exit 1; fi
if CATALOG=1 sh deploy/vps/release.sh plan game.example.org >/dev/null 2>&1; then exit 1; fi
for bad in localhost 'https://game.example.org' 'a..org' 'host:123' 'foo.example/path' '-site.example.org'; do
    if sh deploy/vps/release.sh plan "$bad" >/dev/null 2>&1; then
        echo "Invalid hostname accepted" >&2
        exit 1
    fi
done

fi

python3 deploy/vps/test_chunked_marker.py

# Exercise release decisions offline. Never start the production project in CI.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export TRACE="$work/trace" RELEASE_LOCK_DIR="$work/locks"
export TEST_REVISION=$(git rev-parse HEAD)
cat > "$work/docker" <<'MOCK'
#!/bin/sh
echo "$*" >> "$TRACE"
case "$*" in
    "image inspect --format "*) printf "%s\n" "${LABEL:-$TEST_REVISION}";;
    "image inspect "*) exit "${MISSING:-0}";;
esac
MOCK
cat > "$work/curl" <<'MOCK'
#!/bin/sh
case "$*" in
    *online/me)
        identity='{"player":null}'
        printf '%s\n%s' "${IDENTITY_JSON:-$identity}" "${API_STATUS:-200}"
        [ "${SHORT_API_PATH:-}" != /online/me ] || exit 18
        ;;
    *online/health)
        printf '{"ok":%s,"catalogVersion":"%s"}\n%s' "${HEALTH_OK:-true}" "${HEALTH_VERSION:-$CATALOG_VERSION}" "${API_STATUS:-200}"
        [ "${SHORT_API_PATH:-}" != /online/health ] || exit 18
        ;;
    *redirect_url*) printf https://game.example.org/play/;;
    *http_code*) printf 404;;
    *manifest.json*) echo '"datasets"';;
    *online/solo.html*) echo "${SOLO_PAGE:-id=\"start\"}";;
    *online/multiplayer.html*) echo 'id="join"';;
    *online/custom.html*) echo 'id="custom-start"';;
    *online/app.mjs*) echo "${RACE_MIME:-text/javascript}";;
    *online/) echo 'href="./solo.html" href="./custom.html"'; [ "${MISSING_MULTIPLAYER:-0}" = 1 ] || echo 'href="./multiplayer.html"';;
    *core.mjs*) echo 'Content-Type: text/javascript';;
    *play/) echo 'id="menu-play"';;
esac
if [ -n "${SHORT_TRANSFER_PATH:-}" ]; then
    case "$*" in *"$SHORT_TRANSFER_PATH") exit 18;; esac
fi
MOCK
cat > "$work/df" <<'MOCK'
#!/bin/sh
printf 'Filesystem 1024-blocks Used Available Capacity Mounted on\nmock 20000000 0 %s 0%% /\n' "${MOCK_FREE:-10000000}"
MOCK
chmod +x "$work/docker" "$work/curl" "$work/df"
export PATH="$work:$PATH"
sh deploy/vps/check.sh https://game.example.org /play/ 1
if MISSING_MULTIPLAYER=1 sh deploy/vps/check.sh https://game.example.org /play/ 1; then exit 1; fi
if SOLO_PAGE=fallback sh deploy/vps/check.sh https://game.example.org /play/ 1; then exit 1; fi
if RACE_MIME=text/html sh deploy/vps/check.sh https://game.example.org /play/ 1; then exit 1; fi
# Curl can return useful-looking headers or a partial body and still fail.
for path in /play/core.mjs /online/solo.html /online/app.mjs; do
    if SHORT_TRANSFER_PATH="$path" sh deploy/vps/check.sh https://game.example.org /play/ 1; then
        echo "Incomplete transfer accepted for $path" >&2
        exit 1
    fi
done
SOLO_PAGE=fallback sh deploy/vps/check.sh https://game.example.org /play/ 0
mkdir -p "$RELEASE_LOCK_DIR"
(
    flock -n 8
    if sh deploy/vps/release.sh deploy game.example.org; then exit 1; fi
) 8>"$RELEASE_LOCK_DIR/release.lock"
if MOCK_FREE=1 sh deploy/vps/release.sh deploy game.example.org; then exit 1; fi
if MISSING=1 sh deploy/vps/release.sh deploy game.example.org; then exit 1; fi
if grep -q ' up ' "$TRACE"; then exit 1; fi
: > "$TRACE"
if LABEL=wrong sh deploy/vps/release.sh deploy game.example.org; then exit 1; fi
if grep -q ' up ' "$TRACE"; then exit 1; fi
: > "$TRACE"
sh deploy/vps/release.sh deploy game.example.org
if grep -q ' build ' "$TRACE"; then exit 1; fi
grep -q 'up -d --no-build --pull never --wait' "$TRACE"
: > "$TRACE"
sh deploy/vps/release.sh start game.example.org
grep -q 'up -d --no-build --pull never --wait' "$TRACE"
: > "$TRACE"
sh deploy/vps/release.sh stop game.example.org
grep -q ' stop$' "$TRACE"
: > "$TRACE"
old=$(git rev-parse HEAD)
sh deploy/vps/release.sh rollback game.example.org "$old"
grep -q "image inspect citation-lite:$old" "$TRACE"
if grep -q ' build ' "$TRACE"; then exit 1; fi
: > "$TRACE"
if MISSING=1 sh deploy/vps/release.sh rollback game.example.org "$old"; then exit 1; fi
if grep -q ' up ' "$TRACE"; then exit 1; fi
# Fails before Docker if the production attached disk is not mounted.
: > "$TRACE"
if ONLINE=1 STATE_MOUNT="$work/unmounted" sh deploy/vps/release.sh deploy game.example.org; then exit 1; fi
test ! -s "$TRACE"
version=computer-0123456789abcdef01234567
ONLINE=1 CATALOG=1 CATALOG_VERSION=$version sh deploy/vps/release.sh verify game.example.org
for path in /online/me /online/health; do
    if ONLINE=1 CATALOG=1 CATALOG_VERSION=$version SHORT_API_PATH=$path sh deploy/vps/release.sh verify game.example.org; then
        echo "Verification accepted an incomplete $path response" >&2
        exit 1
    fi
done
if ONLINE=1 IDENTITY_JSON='{"player":null' sh deploy/vps/release.sh verify game.example.org; then exit 1; fi
if ONLINE=1 IDENTITY_JSON='{}' sh deploy/vps/release.sh verify game.example.org; then exit 1; fi
if ONLINE=1 API_STATUS=302 sh deploy/vps/release.sh verify game.example.org; then exit 1; fi
if ONLINE=1 CATALOG=1 CATALOG_VERSION=$version HEALTH_OK=false sh deploy/vps/release.sh verify game.example.org; then exit 1; fi
if ONLINE=1 CATALOG=1 CATALOG_VERSION=$version HEALTH_VERSION=wrong sh deploy/vps/release.sh verify game.example.org; then exit 1; fi
bundled=$(PYTHONPATH=deploy/vps python3 -B -c 'from public_hosting import bundled_version;print(bundled_version())')
ONLINE=1 CATALOG=0 HEALTH_VERSION=$bundled sh deploy/vps/release.sh verify game.example.org
if ONLINE=1 CATALOG=0 HEALTH_VERSION=$bundled HEALTH_OK=false sh deploy/vps/release.sh verify game.example.org; then exit 1; fi
echo 'Release command checks passed'
