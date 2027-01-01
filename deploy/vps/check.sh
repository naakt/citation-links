#!/bin/sh
set -eu
origin=${1:?Usage: sh check.sh https://game.example.org}
origin=${origin%/}
root=${2:-/play/}
online=${3:-0}
case "$online" in 0|1) ;; *) echo "Invalid Online profile"; exit 2;; esac
case "$root" in /play/|/online/) ;; *) echo "Invalid expected root"; exit 2;; esac
require_marker() {
    # Use the same one-MiB response bound as the direct public verifier.
    body=$(python3 "$(dirname "$0")/bounded_get.py" "$origin$1") || return $?
    shift
    for marker do
        printf '%s\n' "$body" | grep -Fq "$marker" || return 1
    done
}
require_marker /play/ 'id="menu-play"'
curl -fsS --max-time 15 "$origin/play/app.mjs" >/dev/null
require_marker /play/manifest.json '"datasets"'
headers=$(curl -fsSI --max-time 15 "$origin/play/core.mjs")
printf '%s\n' "$headers" | grep -iq '^content-type: .*javascript'
redirect=$(curl -sS --max-time 15 -o /dev/null -w '%{redirect_url}' "$origin/")
test "$redirect" = "$origin$root"
if [ "$online" = 1 ] || [ "$root" = /online/ ]; then
    require_marker /online/ 'href="./solo.html"' 'href="./multiplayer.html"' 'href="./custom.html"'
    require_marker /online/solo.html 'id="start"'
    require_marker /online/multiplayer.html 'id="join"'
    require_marker /online/custom.html 'id="custom-start"'
    mime=$(curl -fsS --max-time 15 -o /dev/null -w '%{content_type}' "$origin/online/app.mjs")
    printf '%s\n' "$mime" | grep -iq javascript
fi
for file in dashboard.js data/stats.json .git/config; do
    code=$(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' "$origin/$file")
    test "$code" = 404
done
echo "Release routes verified at $origin"
