"""One-shot direct public IPv4/DNS/TLS verification. No daemon or provider calls."""
import argparse
import ipaddress
import json
import re
import socket
import subprocess
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate_target(domain, address):
    ip = ipaddress.ip_address(address)
    require(ip.version == 4 and ip.is_global and not ip.is_multicast and not ip.is_reserved,
            "Use the VPS's assigned public unicast IPv4 address")
    if domain != str(ip):
        require(len(domain) <= 253 and re.fullmatch(
            r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", domain),
            "Use a public lowercase DNS hostname or the exact assigned public IPv4")
    return str(ip)


def dns_check(domain, address):
    ip = validate_target(domain, address)
    if domain == ip:
        return ip
    records = {row[4][0] for row in socket.getaddrinfo(
        domain, None, family=socket.AF_UNSPEC, type=socket.SOCK_STREAM)}
    require(records == {ip},
            "DNS must resolve only to the assigned VPS IPv4 (no other A or AAAA records)")
    return ip


def valid_contact(value):
    if not isinstance(value, str) or not value or len(value) > 300:
        return False
    try:
        p = urlsplit(value)
        return bool(p.scheme == "https" and p.hostname and not p.username and
                    not p.password and not p.query and not p.fragment)
    except ValueError:
        return False


@dataclass(frozen=True)
class Response:
    body: str
    status: int
    address: str
    redirect: str
    content_type: str


def fetch(url, expected_ip):
    # No proxy, redirects, --insecure, local certificate override or credentials.
    # A normal DNS-based connection must actually arrive at the reviewed origin.
    result = subprocess.run(
        ["curl", "--disable", "--noproxy", "*", "--ipv4", "--proto", "=http,https",
         "--connect-timeout", "5", "--max-time", "15", "--max-filesize", "1048576",
         "--silent", "--show-error", "--write-out",
         "\n%{http_code}\t%{remote_ip}\t%{redirect_url}\t%{content_type}", url],
        check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        encoding="utf-8", errors="replace", timeout=20)
    body, trailer = result.stdout.rsplit("\n", 1)
    code, actual_ip, redirect, content_type = trailer.split("\t")
    require(actual_ip == expected_ip, "Public connection reached an unexpected IPv4 address")
    return Response(body, int(code), actual_ip, redirect, content_type)


def json_object(response):
    value = json.loads(response.body)
    require(isinstance(value, dict), "Expected an API JSON object")
    return value


def check_catalog_health(info, expected_version):
    require(info.get("ok") is True and isinstance(info.get("catalogVersion"), str)
            and bool(info["catalogVersion"]), "Invalid online catalogue health")
    require(info.get("catalogVersion") == expected_version, "Wrong approved catalogue edition")


def check_anonymous_player(info):
    require("player" in info and info["player"] is None, "Unauthenticated identity check failed")


def bundled_version():
    manifest = Path(__file__).resolve().parents[2] / "shared/play/manifest.json"
    data = json.loads(manifest.read_text(encoding="utf-8"))
    editions = [d["id"] for d in data["datasets"] if d.get("active") and d.get("corpus") == "arxiv"]
    require(len(editions) == 1, "Expected exactly one active bundled online edition")
    return editions[0]


def verify(domain, address, online, catalog_version=None):
    ip = dns_check(domain, address)
    origin = "https://" + domain
    if catalog_version is not None:
        require(online and re.fullmatch(r"computer-[a-f0-9]{24}", catalog_version),
                "Catalogue verification requires the exact approved online edition")

    def get(path):
        return fetch(origin + path, ip)

    http = fetch("http://" + domain + "/", ip)
    require(http.status in (301, 302, 307, 308) and http.redirect == origin + "/",
            "HTTP must redirect to public HTTPS on port 443")
    root = get("/")
    require(root.status in (301, 302, 307, 308) and root.redirect == origin + "/play/",
            "HTTPS root must open the play menu")
    lite = get("/play/")
    require(lite.status == 200 and 'id="menu-play"' in lite.body, "Lite fallback unavailable")
    js = get("/play/core.mjs")
    require(js.status == 200 and "javascript" in js.content_type.lower(),
            "JavaScript module unavailable or incorrect MIME type")

    for path in ("/.git/config", "/data/stats.json", "/dashboard.js"):
        require(get(path).status == 404, "Private/source path unexpectedly accessible")

    if online:
        home = get("/online/")
        require(home.status == 200 and "Research Race Online" in home.body,
                "Online game unavailable")
        for page, control in (("solo", "start"), ("multiplayer", "join"), ("custom", "custom-start")):
            require(f'href="./{page}.html"' in home.body, f"Online lobby missing {page} link")
            response = get(f"/online/{page}.html")
            require(response.status == 200 and f'id="{control}"' in response.body,
                    f"Online {page} entry unavailable")
        app = get("/online/app.mjs")
        require(app.status == 200 and "javascript" in app.content_type.lower(),
                "Online race module unavailable or incorrect MIME type")
        health = get("/online/health")
        require(health.status == 200, "Online health unavailable")
        expected_version = catalog_version if catalog_version is not None else bundled_version()
        check_catalog_health(json_object(health), expected_version)
        me = get("/online/me")
        require(me.status == 200, "Unauthenticated identity check unavailable")
        check_anonymous_player(json_object(me))
        privacy = get("/online/privacy-info")
        require(privacy.status == 200 and valid_contact(json_object(privacy).get("contact")),
                "Set a real public HTTPS operator contact before opening online play")
    else:
        require(get("/online/health").status == 404, "Online service is exposed in Lite-only mode")
    print("Direct-origin address, HTTP-to-HTTPS, trusted TLS, selected edition and private-path checks passed.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("dns", "verify"))
    parser.add_argument("domain")
    parser.add_argument("ipv4")
    parser.add_argument("--online", action="store_true")
    parser.add_argument("--catalog-version")
    args = parser.parse_args()
    try:
        if args.action == "dns":
            dns_check(args.domain, args.ipv4)
            print("Origin matches the assigned public IPv4.")
        else:
            verify(args.domain, args.ipv4, args.online, args.catalog_version)
    except (ValueError, OSError, subprocess.SubprocessError, KeyError, TypeError) as error:
        parser.exit(1, f"Direct public hosting check failed: {error}\n")


if __name__ == "__main__":
    main()
