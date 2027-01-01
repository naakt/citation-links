#!/bin/sh
set -eu
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export STATE_MOUNT="$work/ssd" RELEASE_LOCK_DIR="$work/locks"
mkdir -p "$STATE_MOUNT"/catalog "$STATE_MOUNT"/catalog-stage "$STATE_MOUNT"/catalog-rollback "$work/bin"
cat > "$work/bin/id" <<'MOCK'
#!/bin/sh
echo 0
MOCK
cat > "$work/bin/stat" <<'MOCK'
#!/bin/sh
if [ "$2" = %u ]; then echo 0; else exec /usr/bin/stat "$@"; fi
MOCK
cat > "$work/bin/mountpoint" <<'MOCK'
#!/bin/sh
exit "${UNMOUNTED:-0}"
MOCK
cat > "$work/bin/df" <<'MOCK'
#!/bin/sh
printf 'Filesystem Blocks Used Available Capacity Mounted\nmock 10000000 0 10000000 0%% /\n'
MOCK
cat > "$work/bin/docker" <<'MOCK'
#!/bin/sh
case "$1" in info) exit 0;; ps) echo "${RUNNING:-}" ;; esac
MOCK
chmod +x "$work/bin/"*
export PATH="$work/bin:$PATH"
a="$STATE_MOUNT/catalog/citations.sqlite"
s="$STATE_MOUNT/catalog-stage/citations.sqlite"
p="$STATE_MOUNT/catalog-rollback/citations.sqlite"
printf 'old' > "$a"; printf 'candidate' > "$s"
hash=$(sha256sum "$s");hash=${hash%% *}
edition=computer-0123456789abcdef01234567
if UNMOUNTED=1 sh promote-catalog.sh "$hash" "$edition"; then exit 1; fi
if RUNNING=container sh promote-catalog.sh "$hash" "$edition"; then exit 1; fi
if sh promote-catalog.sh "$(printf '%064d' 0)" "$edition"; then exit 1; fi
test "$(cat "$a")" = old
test ! -e "$p"
sh promote-catalog.sh "$hash" "$edition"
test "$(cat "$a")" = candidate
test "$(cat "$p")" = old
test ! -e "$s"
test "$(stat -c %a "$a")" = 444
printf 'next' > "$s"
if sh promote-catalog.sh "$hash" "$edition"; then exit 1; fi
echo 'Catalogue promotion refusal and retained previous file checks passed'
