#!/bin/sh
set -eu
origin=${1:?Usage: sh check.sh https://game.example.org}
origin=${origin%/}
root=${2:-/play/}
online=${3:-0}
case "$online" in 0|1) ;; *) echo "Invalid Online profile"; exit 2;; esac
case "$root" in /play/|/online/) ;; *) echo "Invalid expected root"; exit 2;; esac
get() { curl --fail --silent --show-error --max-time 15 "$origin$1"; }
get /play/ | grep -q 'id="menu-play"'
get /play/app.mjs >/dev/null
get /play/manifest.json | grep -q '"datasets"'
curl -fsSI --max-time 15 "$origin/play/core.mjs" | grep -iq '^content-type: .*javascript'
test "$(curl -sS --max-time 15 -o /dev/null -w '%{redirect_url}' "$origin/")" = "$origin$root"
if [ "$online" = 1 ] || [ "$root" = /online/ ]; then
    lobby=$(get /online/) || exit 1
    for page in solo multiplayer custom; do
        printf '%s\n' "$lobby" | grep -Fq "href=\"./$page.html\""
    done
    get /online/solo.html | grep -q 'id="start"'
    get /online/multiplayer.html | grep -q 'id="join"'
    get /online/custom.html | grep -q 'id="custom-start"'
    curl -fsS --max-time 15 -o /dev/null -w '%{content_type}' "$origin/online/app.mjs" | grep -iq javascript
fi
for file in dashboard.js data/stats.json .git/config; do
    test "$(curl -sS --max-time 15 -o /dev/null -w '%{http_code}' "$origin/$file")" = 404
done
echo "Release routes verified at $origin"
