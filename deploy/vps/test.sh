#!/bin/sh
# Run only on a disposable test runner. Each run owns a distinct Compose project.
set -eu
cd "$(dirname "$0")"
export RELEASE_TAG="test-$$" SITE_ADDRESS=http://:8080
export HTTP_BIND=127.0.0.1:18080 HTTPS_BIND=127.0.0.1:18443
project="lite-test-$$"
stack() { docker compose -p "$project" -f compose.yaml "$@"; }
trap 'stack down --volumes --rmi local' EXIT
stack config -q
stack build
stack up -d --no-build --pull never --wait --wait-timeout 90
stack exec -T game id -u | grep -qx 10001
sh check.sh http://127.0.0.1:18080
stack exec -T -e SITE_ADDRESS=game.example.org game caddy validate --adapter caddyfile --config /etc/caddy/Caddyfile

# Exercise the optional API via Caddy without exposing an API port.
export ONLINE_ORIGIN=http://127.0.0.1:18080
stack() { docker compose -p "$project" -f compose.yaml -f online.yaml "$@"; }
stack build online
stack up -d --no-build --pull never --wait --wait-timeout 90
curl -fsS "$ONLINE_ORIGIN/online/me" | grep -q '"player":null'
curl -fsS "$ONLINE_ORIGIN/online/" | grep -q 'Research Race Online'
sh check.sh "$ONLINE_ORIGIN"

# Both containers share one CPU and retain the actual production memory,
# swap and PID limits. The load driver runs on the test host, not in the VPS.
export QA_CPU=$(awk '/^Cpus_allowed_list:/ {print $2}' /proc/self/status | cut -d, -f1 | cut -d- -f1)
stack() { docker compose -p "$project" -f compose.yaml -f online.yaml -f qa-resources.yaml "$@"; }
stack up -d --no-build --pull never --wait --wait-timeout 90
for service in game online; do
    id=$(stack ps -q "$service")
    case "$service" in game) mem=134217728 ;; online) mem=469762048 ;; esac
    test "$(docker inspect --format '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}} {{.HostConfig.CpusetCpus}}' "$id")" = "$mem $mem $QA_CPU"
done
LOAD_SECONDS=${LOAD_SECONDS:-45} node ../../online/test/load-client.mjs "$ONLINE_ORIGIN/online/" "$ONLINE_ORIGIN"
for service in game online; do
    id=$(stack ps -q "$service")
    test "$(docker inspect --format '{{.State.OOMKilled}} {{.RestartCount}}' "$id")" = "false 0"
    docker stats --no-stream --format '{{.Name}} CPU={{.CPUPerc}} memory={{.MemUsage}}' "$id"
    # cgroup v2 exposes peak bytes and OOM counters; the inspect checks above
    # are mandatory even on a runner without these optional metrics.
    stack exec -T "$service" sh -c 'if [ -r /sys/fs/cgroup/memory.peak ]; then cat /sys/fs/cgroup/memory.peak; fi; if [ -r /sys/fs/cgroup/memory.events ]; then cat /sys/fs/cgroup/memory.events; fi'
done
if [ "${RUN_ONLINE_BROWSER:-0}" = 1 ]; then
    # Match production Secure/HttpOnly __Host-cookie semantics. The local
    # IP certificate is issued by Caddy's internal test CA; only the browser
    # test context ignores its untrusted test certificate.
    export SITE_ADDRESS=https://127.0.0.1:8443 ONLINE_ORIGIN=https://127.0.0.1:18443
    stack up -d --no-build --pull never --wait --wait-timeout 90
    curl -kfsS --max-time 15 "$ONLINE_ORIGIN/online/me" | grep -q '"player":null'
    python3 ../../online/test/browser_smoke.py "$ONLINE_ORIGIN/online/"
fi
