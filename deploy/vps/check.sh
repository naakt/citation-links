#!/bin/sh
set -eu
origin=${1:?Usage: sh check.sh https://game.example.org}
origin=${origin%/}
get() { curl --fail --silent --show-error --max-time 15 "$origin$1"; }
get /play/ | grep -q 'id="menu-play"'
get /play/app.mjs >/dev/null
get /play/manifest.json | grep -q '"datasets"'
curl -fsSI --max-time 15 "$origin/play/core.mjs" | grep -iq '^content-type: .*javascript'
test "$(curl -sS --max-time 15 -o /dev/null -w '%{redirect_url}' "$origin/")" = "$origin/play/"
for file in dashboard.js data/stats.json .git/config; do
    test "$(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' "$origin/$file")" = 404
done
echo "Lite checks passed at $origin"
