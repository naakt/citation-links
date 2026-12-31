#!/bin/sh
# Root operator only, same-filesystem, reviewed immutable input, drained online service.
set -eu
umask 077
fail(){ echo "$*" >&2; exit 1; }
[ "$#" = 2 ] || fail "Usage: promote-catalog.sh TRUSTED_SHA256 APPROVED_EDITION"
hash=$1; version=$2
printf '%s\n' "$hash" | grep -Eq '^[a-f0-9]{64}$' || fail "Expected exact reviewed whole-file SHA-256."
printf '%s\n' "$version" | grep -Eq '^computer-[a-f0-9]{24}$' || fail "Expected exact reviewed edition."
[ "$(id -u)" = 0 ] || fail "Root-controlled mount and staging required."
mount=${STATE_MOUNT:-/srv/citation-data}
mountpoint -q "$mount" || fail "Attached SSD not mounted."
mount=$(realpath "$mount")
lockdir=${RELEASE_LOCK_DIR:-/run/citation-release}
[ ! -L "$lockdir" ] || fail "Release lock directory is a symlink."
install -d -m 0700 "$lockdir"
[ ! -L "$lockdir/release.lock" ] || fail "Release lock is a symlink."
exec 9>"$lockdir/release.lock"
flock -n 9 || fail "Release, backup or promotion already running."
# All three directories must be pre-created by administrator on the attached filesystem.
for dir in "$mount/catalog" "$mount/catalog-stage" "$mount/catalog-rollback"; do
    [ -d "$dir" ] && [ ! -L "$dir" ] && [ "$(stat -c %u "$dir")" = 0 ] || fail "Invalid root-controlled catalogue directory."
    [ -z "$(find "$dir" -maxdepth 0 -perm /022 -print)" ] || fail "Catalogue directories must not be group/world writable."
    [ "$(stat -c %d "$dir")" = "$(stat -c %d "$mount")" ] || fail "Catalogue directories must share the attached filesystem."
done
stage="$mount/catalog-stage/citations.sqlite"
active="$mount/catalog/citations.sqlite"
previous="$mount/catalog-rollback/citations.sqlite"
[ -f "$stage" ] && [ ! -L "$stage" ] && [ "$(stat -c %u "$stage")" = 0 ] || fail "Missing trusted standalone candidate."
[ -z "$(find "$stage" -maxdepth 0 -perm /022 -print)" ] || fail "Candidate must not be group/world writable."
[ "$(stat -c %s "$stage")" -gt 0 ] && [ "$(stat -c %s "$stage")" -le 4294967296 ] || fail "Invalid candidate file size."
for file in "$stage" "$active" "$previous"; do
    [ ! -L "$file" ] || fail "Catalogue symlinks are not allowed."
    for suffix in -wal -shm -journal; do [ ! -e "$file$suffix" ] || fail "Unexpected SQLite sidecar."; done
done
[ ! -e "$previous" ] || fail "Archive previous verified catalogue off-host before another promotion."
[ ! -e "$active" ] || { [ -f "$active" ] && [ "$(stat -c %u "$active")" = 0 ] && [ -z "$(find "$active" -maxdepth 0 -perm /022 -print)" ]; } || fail "Invalid active catalogue."
[ "$(df -Pk "$mount" | awk 'END{print $4}')" -ge 2097152 ] || fail "Less than 2 GiB attached disk free."
docker info >/dev/null
[ -z "$(docker ps -q --filter label=com.docker.compose.project=citation-lite --filter label=com.docker.compose.service=online)" ] || fail "Stop and drain online service before promotion."
# Hash is streamed, no import, indexing, full graph traversal, copy or SQLite scan.
actual=$(nice -n 10 sha256sum "$stage")
[ "${actual%% *}" = "$hash" ] || fail "Trusted candidate digest mismatch."
chmod 0444 "$stage"
if [ -e "$active" ]; then ln -- "$active" "$previous"; fi
# Atomic replacement on the same filesystem; the previous inode is retained.
mv -T -- "$stage" "$active"
printf 'Promoted candidate. Set CATALOG_VERSION=%s, verify exact version using the reviewed release.\n' "$version"
