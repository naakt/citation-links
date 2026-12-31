#!/bin/sh
# Local operator diagnostics, never served publicly, no new daemon or port.
set -eu
state=${STATE_MOUNT:-/srv/citation-data}
status=0
available=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)
printf 'Available host RAM: %s KiB\n' "$available"
if [ "$available" -lt 153600 ]; then echo "WARN: less than 150 MiB available"; status=1; fi
df -h /
rootfree=$(df -Pk / | awk 'END{print $4}')
if [ "$rootfree" -lt 5242880 ]; then echo "WARN: less than 5 GiB system disk free"; status=1; fi
if mountpoint -q "$state"; then
    df -h "$state"
    statefree=$(df -Pk "$state" | awk 'END{print $4}')
    if [ "$statefree" -lt 2097152 ]; then echo "WARN: less than 2 GiB attached disk free"; status=1; fi
    for f in "$state/players/online.sqlite" "$state/players/online.sqlite-wal"; do
        if [ -f "$f" ]; then du -h "$f"; fi
    done
else
    echo "WARN: attached SSD not mounted"; status=1
fi
for service in game $(if [ "${ONLINE:-0}" = 1 ]; then echo online; fi); do
    if [ -z "$(docker ps -q --filter label=com.docker.compose.project=citation-lite --filter label=com.docker.compose.service="$service")" ]; then
        echo "WARN: expected $service container is not running"; status=1
    fi
done
ids=$(docker ps -aq --filter label=com.docker.compose.project=citation-lite)
if [ -n "$ids" ]; then
    # shellcheck disable=SC2086 -- docker prints whitespace-separated IDs.
    report=$(docker inspect --format '{{.Name}} state={{.State.Status}} OOM={{.State.OOMKilled}} restarts={{.RestartCount}}' $ids)
    printf '%s\n' "$report"
    if printf '%s\n' "$report" | grep -Eq 'state=[^ ]+ OOM=true|state=(exited|dead|restarting|created)|restarts=[1-9]'; then status=1; fi
    running=$(docker ps -q --filter label=com.docker.compose.project=citation-lite)
    if [ -n "$running" ]; then
        docker stats --no-stream --format '{{.Name}} CPU={{.CPUPerc}} memory={{.MemUsage}}' $running
    else status=1; fi
else
    echo "WARN: no citation containers"; status=1
fi
free -h
exit "$status"
