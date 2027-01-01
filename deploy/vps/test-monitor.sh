#!/bin/sh
set -eu
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export STATE_MOUNT="$work/state"
mkdir -p "$STATE_MOUNT/backups" "$work/bin"
printf '#!/bin/sh\nexit 0\n' > "$work/bin/mountpoint"
chmod +x "$work/bin/mountpoint"
export PATH="$work/bin:$PATH"
if sh check-backup-age.sh; then exit 1; fi
f="$STATE_MOUNT/backups/citation-fixture.sqlite"
printf 'fixture' > "$f"
if sh check-backup-age.sh; then exit 1; fi
printf 'fixture checksum' > "$f.sha256"
sh check-backup-age.sh
touch -d '2 days ago' "$f"
if sh check-backup-age.sh; then exit 1; fi
echo 'Backup freshness tests passed'
