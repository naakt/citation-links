#!/bin/sh
# Host-side private backup. Run from a reviewed VPS checkout; no public endpoint.
set -eu
umask 077
fail() { echo "$*" >&2; exit 1; }
mount=${STATE_MOUNT:-/srv/citation-data}
mountpoint -q "$mount" || fail "Attached SSD is not mounted."
mount=$(realpath "$mount")
state="$mount/players"
[ -d "$state" ] && [ ! -L "$state" ] || fail "Missing or invalid state directory."
dest="$mount/backups"
[ ! -L "$dest" ] || fail "Backup directory is a symlink."
install -d -m 0700 "$dest"
# Avoid racing a release or catalogue promotion. A backup can safely skip and retry later.
lockdir=${RELEASE_LOCK_DIR:-/run/citation-release}
[ ! -L "$lockdir" ] || fail "Release lock directory is a symlink."
install -d -m 0700 "$lockdir"
[ ! -L "$lockdir/release.lock" ] || fail "Release lock is a symlink."
exec 8>"$lockdir/release.lock"
flock -n 8 || fail "A release or catalogue operation is running."
# Prevent overlapping timer/manual backups. Docker access is operator-only.
exec 9>"$mount/.citation-backup.lock"
flock -n 9 || fail "Another backup is running."
ids=$(docker ps -q --filter label=com.docker.compose.project=citation-lite --filter label=com.docker.compose.service=online)
set -- $ids
[ "$#" = 1 ] || fail "Expected one running online container."
id=$1
source=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/state"}}{{.Source}}{{end}}{{end}}' "$id")
[ "$source" = "$state" ] || fail "Running container is not using the mounted state directory."
revision=$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$id")
printf '%s\n' "$revision" | grep -Eq '^([a-f0-9]{40}|[a-f0-9]{64})$' || fail "Unknown running image revision."
snapshot=$(docker exec --user 1000:1000 "$id" node --max-old-space-size=64 online/backup.mjs)
printf '%s\n' "$snapshot" | grep -Eq '^/state/\.snapshot-[A-Za-z0-9]{6}/online\.sqlite$' || fail "Unexpected snapshot path."
stamp=$(date -u +%Y%m%dT%H%M%SZ)
tmp=$(mktemp "$dest/.citation-$stamp-XXXXXX")
trap 'rm -f -- "$tmp"' EXIT
# Read through the non-root container, not as host root following a path
# controlled by the app. No TTY: preserve the database bytes.
docker exec --user 1000:1000 "$id" cat "$snapshot" > "$tmp"
[ -s "$tmp" ] || fail "Empty snapshot."
chmod 0600 "$tmp"
target="$dest/citation-$stamp-${tmp##*-}.sqlite"
[ ! -e "$target" ] || fail "Backup filename collision."
mv -- "$tmp" "$target"
trap - EXIT
# Revision evidence precedes the checksum: the freshness monitor sees only complete sets.
printf '%s\n' "$revision" > "$target.revision"
(cd "$dest" && sha256sum "${target##*/}" > "${target##*/}.sha256")
docker exec --user 1000:1000 "$id" rm -- "$snapshot"
docker exec --user 1000:1000 "$id" rmdir -- "$(dirname "$snapshot")"
# Keep seven days of local snapshots, only after a new successful backup.
find "$dest" -maxdepth 1 -type f \( -name 'citation-*.sqlite' -o -name 'citation-*.sqlite.sha256' -o -name 'citation-*.sqlite.revision' \) -mtime +7 -delete
echo "Private SQLite snapshot completed: $target"
