#!/bin/sh
# Explicit direct-launch wrapper. No DNS, firewall or Cloudflare changes.
set -eu
cd "$(dirname "$0")/../.."
fail() { echo "$*" >&2; exit 1; }
[ "$#" = 3 ] || fail "Usage: sh public-release.sh plan|deploy|verify game.example.org PUBLIC_IPV4"
action=$1
domain=$2
ip=$3
[ "${EDGE:-direct}" = direct ] || fail "Refusing to switch a tunnel profile implicitly. Select EDGE=direct explicitly."
export EDGE=direct
case "${ONLINE:-}" in 0|1) ;; *) fail "Set ONLINE=0 (Lite only) or ONLINE=1 (full game).";; esac
case "${CATALOG:-0}" in 0|1) ;; *) fail "CATALOG must be 0 or 1.";; esac
[ "${CATALOG:-0}" != 1 ] || [ "$ONLINE" = 1 ] || fail "CATALOG=1 requires ONLINE=1."
if [ "${CATALOG:-0}" = 1 ]; then
    printf '%s\n' "${CATALOG_VERSION:-}" | grep -Eq '^computer-[a-f0-9]{24}$' ||
        fail "Set the exact approved CATALOG_VERSION."
fi
case "$action" in
    plan|deploy)
        python3 deploy/vps/public_hosting.py dns "$domain" "$ip"
        if [ "$action" = deploy ] && [ "$ONLINE" = 1 ]; then
            python3 -B -c 'import sys; sys.path.insert(0,"deploy/vps"); from public_hosting import valid_contact; sys.exit(0 if valid_contact(sys.argv[1]) else 1)' "${PUBLIC_PRIVACY_CONTACT_URL:-}" ||
                fail "Configure a public HTTPS operator contact URL before online launch."
        fi
        sh deploy/vps/release.sh "$action" "$domain"
        [ "$action" = deploy ] || exit 0
        ;;
    verify) ;;
    *) fail "Unknown action.";;
esac
set -- verify "$domain" "$ip"
if [ "$ONLINE" = 1 ]; then
    set -- "$@" --online
    if [ "${CATALOG:-0}" = 1 ]; then set -- "$@" --catalog-version "$CATALOG_VERSION"; fi
fi
python3 deploy/vps/public_hosting.py "$@"
[ "$action" != deploy ] || echo "Repeat verify independently from an external network before inviting players."
