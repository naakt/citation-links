#!/bin/sh
# Load ONLY an artifact from the successful, trusted main-branch CI run.
set -eu
dir=${1:?Usage: load-images.sh /path/to/extracted/artifact}
case "$dir" in /*) ;; *) dir="$(pwd)/$dir";; esac
cd "$(dirname "$0")/../.."
revision=$(git rev-parse HEAD)
[ "$(cat "$dir/REVISION")" = "$revision" ] || { echo "Artifact revision mismatch" >&2; exit 1; }
expected=$(cat "$dir/SHA256SUMS")
actual=$(cd "$dir" && sha256sum images.tar.gz)
[ "$expected" = "$actual" ] || { echo "Artifact checksum mismatch" >&2; exit 1; }
docker load -i "$dir/images.tar.gz"
for service in lite online; do
    image="citation-$service:$revision"
    label=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")
    [ "$label" = "$revision" ] || { echo "Wrong image label: $image" >&2; exit 1; }
done
