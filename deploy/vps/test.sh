#!/bin/sh
# Run only on a disposable test runner. Each run owns a distinct Compose project.
set -eu
cd "$(dirname "$0")"
export RELEASE_TAG="test-$$" SITE_ADDRESS=http://:8080 HOME_PATH=/play/
export HTTP_BIND=127.0.0.1:18080 HTTPS_BIND=127.0.0.1:18443
project="lite-test-$$"
stack() { docker compose -p "$project" -f compose.yaml "$@"; }
catalog_work=
cleanup() {
    stack down --volumes --rmi local
    if [ -n "$catalog_work" ]; then rm -rf -- "$catalog_work"; fi
}
trap cleanup EXIT
stack config -q
stack build
stack up -d --no-build --pull never --wait --wait-timeout 90
stack exec -T game id -u | grep -qx 10001
sh check.sh http://127.0.0.1:18080
stack exec -T -e SITE_ADDRESS=game.example.org game caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile

# Exercise the optional API via Caddy without exposing an API port.
export ONLINE_ORIGIN=http://127.0.0.1:18080 HOME_PATH=/online/
# CI also exercises the real catalogue mount using a synthetic 100k-work,
# 1M-edge source. The build is off-host, before constraining the services.
if [ "${QA_CATALOG:-0}" = 1 ]; then
    catalog_work=$(mktemp -d)
    export STATE_MOUNT="$catalog_work"
    python3 ../../tools/catalog/qa_fixture.py "$catalog_work/catalog"
    chmod 0755 "$catalog_work/catalog"
    chmod 0444 "$catalog_work/catalog/citations.sqlite"
    export CITATION_CATALOG="$catalog_work/catalog/citations.sqlite"
fi
online_stack() {
    if [ "${QA_CATALOG:-0}" = 1 ]; then set -- -f catalog.yaml "$@"; fi
    docker compose -p "$project" -f compose.yaml -f online.yaml "$@"
}
stack() { online_stack "$@"; }
stack build online
stack up -d --no-build --pull never --wait --wait-timeout 90
curl -fsS "$ONLINE_ORIGIN/online/me" | grep -q '"player":null'
curl -fsS "$ONLINE_ORIGIN/online/" | grep -q 'Research Race Online'
sh check.sh "$ONLINE_ORIGIN" /online/

# Both containers share one CPU and retain the actual production memory,
# swap and PID limits. The load driver runs on the test host, not in the VPS.
export QA_CPU=$(awk '/^Cpus_allowed_list:/ {print $2}' /proc/self/status | cut -d, -f1 | cut -d- -f1)
stack() { online_stack -f qa-resources.yaml "$@"; }
stack up -d --no-build --pull never --wait --wait-timeout 90
for service in game online; do
    id=$(stack ps -q "$service")
    case "$service" in game) mem=134217728 ;; online) mem=469762048 ;; esac
    test "$(docker inspect --format '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}} {{.HostConfig.CpusetCpus}}' "$id")" = "$mem $mem $QA_CPU"
done
if [ "${QA_CATALOG:-0}" = 1 ]; then
    id=$(stack ps -q online)
    test "$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/catalog"}}{{.RW}}{{end}}{{end}}' "$id")" = false
fi
# Test the real secure cookie on a local TLS hostname (with SNI and an
# explicit internal issuer); this runs first to surface browser failures
# before the longer load test. No production config is changed.
if [ "${RUN_ONLINE_BROWSER:-0}" = 1 ]; then
    export SITE_ADDRESS=https://localhost:8443 ONLINE_ORIGIN=https://localhost:18443
    stack() { online_stack -f qa-resources.yaml -f qa-https.yaml "$@"; }
    stack up -d --no-build --pull never --wait --wait-timeout 90
    if ! curl -4 -kfsS --retry 5 --retry-all-errors --retry-delay 1 --max-time 10 "$ONLINE_ORIGIN/online/me" | grep -q '"player":null'; then
        stack logs --tail 40 game >&2
        exit 1
    fi
    python3 ../../online/test/browser_smoke.py "$ONLINE_ORIGIN/online/"
    export SITE_ADDRESS=http://:8080 ONLINE_ORIGIN=http://127.0.0.1:18080
    stack() { online_stack -f qa-resources.yaml "$@"; }
    stack up -d --no-build --pull never --wait --wait-timeout 90
fi
LOAD_SECONDS=${LOAD_SECONDS:-45} node ../../online/test/load-client.mjs "$ONLINE_ORIGIN/online/" "$ONLINE_ORIGIN"
for service in game online; do
    id=$(stack ps -q "$service")
    test "$(docker inspect --format '{{.State.OOMKilled}} {{.RestartCount}}' "$id")" = "false 0"
    docker stats --no-stream --format '{{.Name}} CPU={{.CPUPerc}} memory={{.MemUsage}}' "$id"
    # cgroup v2 exposes peak bytes and OOM counters; the inspect checks above
    # are mandatory even on a runner without these optional metrics.
    stack exec -T "$service" sh -c 'if [ -r /sys/fs/cgroup/memory.peak ]; then cat /sys/fs/cgroup/memory.peak; fi; if [ -r /sys/fs/cgroup/memory.events ]; then cat /sys/fs/cgroup/memory.events; fi'
done
# Exercise the real packaged native backup command with a live SQLite WAL.
snapshot=$(stack exec -T online node --max-old-space-size=64 online/backup.mjs)
printf '%s\n' "$snapshot" | grep -Eq '^/state/\.snapshot-[A-Za-z0-9]{6}/online\.sqlite$'
stack exec -T online test -s "$snapshot"
stack exec -T online rm -- "$snapshot"
stack exec -T online rmdir -- "$(dirname "$snapshot")"
