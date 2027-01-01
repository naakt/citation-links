#!/bin/sh
# Use a disposable Docker runner. Never grant the test the host network namespace.
set -eu
cd "$(dirname "$0")"
python3 -B test_harden.py
image="citation-guard-test:$$"
name="guard-$$"
cleanup() {
    docker rm -f "$name" >/dev/null 2>&1 || :
    docker image rm "$image" >/dev/null 2>&1 || :
}
trap cleanup EXIT
docker build -t "$image" - <<'DOCKER'
FROM debian:13-slim
RUN apt-get update && apt-get install -y --no-install-recommends nftables python3 systemd iproute2 openssh-server
DOCKER
docker run -d --name "$name" --cap-add NET_ADMIN --network bridge \
    --mount "type=bind,src=$PWD,dst=/test,readonly" -w /test "$image" sleep 120
address=$(docker inspect -f '{{.NetworkSettings.Networks.bridge.IPAddress}}' "$name")
docker exec "$name" mkdir -p /run/sshd
docker exec -d "$name" /usr/sbin/sshd -D -p 2222
ssh_banner() {
    python3 - "$address" <<'PYTHON'
import socket
import sys
with socket.create_connection((sys.argv[1], 2222), timeout=5) as conn:
    if not conn.makefile("rb").readline().startswith(b"SSH-2.0-"):
        sys.exit("SSH listener unreachable")
PYTHON
}
docker exec -d "$name" python3 -m http.server 3000
probe() { curl --noproxy '*' -fsS --max-time 2 "http://$address:$1/" -o /dev/null; }
sleep 2
ssh_banner
probe 3000
docker exec "$name" python3 -B -c '
import harden as g
g.run(g.NFT, "add", "table", "inet", "unrelated")
unit = g.Path("/tmp/citation-guard.service")
unit.write_text(g.SERVICE)
g.run("systemd-analyze", "verify", "--man=no", str(unit))
ports = g.ssh_ports(2222, [])
assert 2222 in ports
rules = g.render("eth0", ports)
g.run(g.NFT, "--check", "-f", "-", data=rules)
g.run(g.NFT, "-f", "-", data=rules)
assert g.present()
'
ssh_banner
if probe 3000; then echo "Unexpected access to private port" >&2; exit 1; fi
docker exec "$name" nft delete table inet citation_guard
docker exec "$name" nft list table inet unrelated
probe 3000

