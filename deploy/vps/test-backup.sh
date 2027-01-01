#!/bin/sh
# Offline wrapper regression. SQLite consistency is tested separately using
# online/test/backup.test.mjs. No production container or real mount is used.
set -eu
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export STATE_MOUNT="$work/ssd" TRACE="$work/trace" RELEASE_LOCK_DIR="$work/locks"
mkdir -p "$STATE_MOUNT/players" "$work/bin"
export STATE_MOUNT=$(realpath "$STATE_MOUNT")
cat > "$work/bin/mountpoint" <<'MOCK'
#!/bin/sh
exit "${UNMOUNTED:-0}"
MOCK
cat > "$work/bin/docker" <<'MOCK'
#!/bin/sh
echo "$*" >> "$TRACE"
case "$1" in
    ps) echo container;;
    inspect) case "$*" in *org.opencontainers.image.revision*) printf '%040d\n' 1;; *) printf '%s\n' "${WRONG_SOURCE:-$STATE_MOUNT/players}";; esac;;
    exec)
        case "$*" in
            *backup.mjs*) printf '%s\n' "${SNAPSHOT:-/state/.snapshot-ABC123/online.sqlite}";;
            *' cat '*) printf 'test fixture bytes';;
        esac;;
esac
MOCK
chmod +x "$work/bin/mountpoint" "$work/bin/docker"
export PATH="$work/bin:$PATH"
if UNMOUNTED=1 sh deploy/vps/backup-state.sh; then exit 1; fi
test ! -e "$TRACE"
if WRONG_SOURCE=/wrong sh deploy/vps/backup-state.sh; then exit 1; fi
if grep -q 'backup.mjs' "$TRACE"; then exit 1; fi
if SNAPSHOT=/state/other.sqlite sh deploy/vps/backup-state.sh; then exit 1; fi
if grep -q ' cat ' "$TRACE"; then exit 1; fi
sh deploy/vps/backup-state.sh
test "$(find "$STATE_MOUNT/backups" -name 'citation-*.sqlite' | wc -l)" -eq 1
(cd "$STATE_MOUNT/backups" && sha256sum -c ./*.sha256)
test -s "$STATE_MOUNT"/backups/citation-*.sqlite.revision
test "$(stat -c %a "$STATE_MOUNT"/backups/citation-*.sqlite)" = 600
grep -q 'exec --user 1000:1000 container cat /state/.snapshot-ABC123/online.sqlite' "$TRACE"
echo 'Backup wrapper guards passed'
