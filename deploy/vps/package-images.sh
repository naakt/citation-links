#!/bin/sh
# Run only on a trusted build machine/CI, not the 1 GiB production VPS.
set -eu
dest=${1:?Usage: package-images.sh /absolute/path/to/output}
case "$dest" in /*) ;; *) echo "Use an absolute output path" >&2; exit 1;; esac
cd "$(dirname "$0")/../.."
[ -z "$(git status --porcelain --untracked-files=normal)" ] || exit 1
revision=$(git rev-parse HEAD)
mkdir -p "$dest"
docker build --pull --label "org.opencontainers.image.revision=$revision" -f deploy/vps/Dockerfile -t "citation-lite:$revision" .
docker build --pull --label "org.opencontainers.image.revision=$revision" -f online/Dockerfile -t "citation-online:$revision" .
# Use a single deterministic filename and explicitly check both docker save and gzip.
docker save -o "$dest/images.tar" "citation-lite:$revision" "citation-online:$revision"
gzip -1 "$dest/images.tar"
(cd "$dest" && sha256sum images.tar.gz > SHA256SUMS && printf '%s\n' "$revision" > REVISION)
