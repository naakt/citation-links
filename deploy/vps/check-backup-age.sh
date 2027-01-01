#!/bin/sh
# Cheap freshness check; never scan/hash all backups during normal monitoring.
set -eu
mount=${STATE_MOUNT:-/srv/citation-data}
mountpoint -q "$mount" || { echo "Backup mount unavailable."; exit 1; }
[ -d "$mount/backups" ] && [ ! -L "$mount/backups" ] || { echo "Backup directory unavailable."; exit 1; }
# A daily job plus 12h margin. A checksum sidecar must exist; periodic restore verifies bytes.
for file in "$mount"/backups/citation-*.sqlite; do
    [ -f "$file" ] && [ ! -L "$file" ] && [ -s "$file" ] && [ -s "$file.sha256" ] && [ ! -L "$file.sha256" ] || continue
    if [ -n "$(find "$file" -maxdepth 0 -type f -mmin -2160 -print)" ]; then
        echo "Recent completed backup found."; exit 0
    fi
done
echo "No completed backup in the last 36 hours."; exit 1
