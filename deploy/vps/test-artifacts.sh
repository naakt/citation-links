#!/bin/sh
# Offline integrity and provenance guard regression; no real images loaded.
set -eu
cd "$(dirname "$0")/../.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export TRACE="$work/trace" EXPECTED=$(git rev-parse HEAD)
mkdir "$work/bin" "$work/bundle"
cat > "$work/bin/docker" <<'MOCK'
#!/bin/sh
echo "$*" >> "$TRACE"
if [ "$1" = image ]; then printf '%s\n' "${LABEL:-$EXPECTED}"; fi
MOCK
chmod +x "$work/bin/docker"
export PATH="$work/bin:$PATH"
printf 'fixture archive' > "$work/bundle/images.tar.gz"
printf '%s\n' "$EXPECTED" > "$work/bundle/REVISION"
(cd "$work/bundle" && sha256sum images.tar.gz > SHA256SUMS)
sh deploy/vps/load-images.sh "$work/bundle"
grep -q 'load -i' "$TRACE"
: > "$TRACE"
printf 'wrong\n' > "$work/bundle/REVISION"
if sh deploy/vps/load-images.sh "$work/bundle"; then exit 1; fi
test ! -s "$TRACE"
printf '%s\n' "$EXPECTED" > "$work/bundle/REVISION"
printf 'corrupt' >> "$work/bundle/images.tar.gz"
if sh deploy/vps/load-images.sh "$work/bundle"; then exit 1; fi
test ! -s "$TRACE"
(cd "$work/bundle" && sha256sum images.tar.gz > SHA256SUMS)
if LABEL=wrong sh deploy/vps/load-images.sh "$work/bundle"; then exit 1; fi
echo 'Artifact integrity and label guard checks passed'
