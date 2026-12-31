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
export ONLINE_ORIGIN=http://127.0.0.1:18080 SIGNUP=closed
stack() { docker compose -p "$project" -f compose.yaml -f online.yaml "$@"; }
stack build online
stack up -d --no-build --pull never --wait --wait-timeout 90
curl -fsS "$ONLINE_ORIGIN/online/me" | grep -q '"signup":false'
curl -fsS "$ONLINE_ORIGIN/online/" | grep -q 'Research Race Online'
sh check.sh "$ONLINE_ORIGIN"
