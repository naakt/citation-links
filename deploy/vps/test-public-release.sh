#!/bin/sh
set -eu
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export TRACE="$work/trace" PATH="$work:$PATH"
cat > "$work/python3" <<'MOCK'
#!/bin/sh
printf '%s\n' "$*" >> "$TRACE"
if [ "${DNS_FAIL:-0}" = 1 ]; then exit 1; fi
if [ "$1" = -B ] && [ "$2" = -c ] && [ "${CONTACT_FAIL:-0}" = 1 ]; then exit 1; fi
MOCK
cat > "$work/sh" <<'MOCK'
#!/bin/sh
printf 'release %s EDGE=%s\n' "$*" "$EDGE" >> "$TRACE"
MOCK
chmod +x "$work/python3" "$work/sh"
# Invoke using /bin/sh explicitly, only the delegate is mocked.
call() { /bin/sh public-release.sh "$1" game.example.org 8.8.8.8; }
if EDGE=tunnel ONLINE=1 call deploy; then exit 1; fi
test ! -e "$TRACE"
if ONLINE=0 CATALOG=1 call deploy; then exit 1; fi
test ! -e "$TRACE"
if ONLINE=1 CATALOG=1 call deploy; then exit 1; fi
test ! -e "$TRACE"
if ONLINE=1 DNS_FAIL=1 call deploy; then exit 1; fi
if grep -q '^release' "$TRACE"; then exit 1; fi
: > "$TRACE"
if ONLINE=1 CONTACT_FAIL=1 call deploy; then exit 1; fi
if grep -q '^release' "$TRACE"; then exit 1; fi
: > "$TRACE"
ONLINE=0 call plan
grep -q 'release deploy/vps/release.sh plan game.example.org EDGE=direct' "$TRACE"
: > "$TRACE"
ONLINE=1 CATALOG=1 CATALOG_VERSION=computer-0123456789abcdef01234567 PUBLIC_PRIVACY_CONTACT_URL=https://example.org/contact call deploy
grep -q 'release deploy/vps/release.sh deploy game.example.org EDGE=direct' "$TRACE"
grep -q 'verify game.example.org 8.8.8.8 --online --catalog-version computer-0123456789abcdef01234567' "$TRACE"
: > "$TRACE"
ONLINE=1 call verify
if grep -q '^release' "$TRACE"; then exit 1; fi
grep -q 'verify game.example.org 8.8.8.8 --online' "$TRACE"
echo 'Public launch wrapper guards passed'
