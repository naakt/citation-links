#!/bin/sh
# No metrics listener, external agent or secrets. Run every 5 minutes via systemd.
set -eu
cd "$(dirname "$0")"
domain=${CITATION_DOMAIN:?Set CITATION_DOMAIN in the root-owned production profile}
status=0
sh release.sh verify "$domain" || status=1
sh health-report.sh || status=1
if [ "${ONLINE:-0}" = 1 ]; then sh check-backup-age.sh || status=1; fi
exit "$status"
