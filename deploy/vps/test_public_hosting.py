"""Offline resolver and HTTP response tests; never call a public origin."""
import json
import socket
import subprocess
import unittest
from unittest.mock import patch

from public_hosting import Response, bundled_version, dns_check, fetch, validate_target, verify

DOMAIN = "game.example.org"
IP = "8.8.8.8"  # mock only; no real calls
VERSION = "computer-0123456789abcdef01234567"


def record(address, family=socket.AF_INET):
    return (family, socket.SOCK_STREAM, 6, "", (address, 0))


class PublicHostingTest(unittest.TestCase):
    def test_exact_ipv4_and_reject_wrong_address_or_aaaa(self):
        for records, accepted in (
            ([record(IP)], True),
            ([record(IP), record(IP)], True),
            ([record(IP), record("9.9.9.9")], False),
            ([record(IP), record("2001:4860:4860::8888", socket.AF_INET6)], False),
            ([], False),
        ):
            with patch("public_hosting.socket.getaddrinfo", return_value=records):
                if accepted:
                    self.assertEqual(dns_check(DOMAIN, IP), IP)
                else:
                    with self.assertRaises(ValueError):
                        dns_check(DOMAIN, IP)
        for ip in ("127.0.0.1", "10.0.0.1", "192.0.2.1", "224.1.1.1", "::1", "not-an-ip"):
            with self.assertRaises(ValueError):
                validate_target(DOMAIN, ip)
        for domain in ("localhost", "https://game.example.org", "game.example.org:443", "x..org"):
            with self.assertRaises(ValueError):
                validate_target(domain, IP)

    def test_public_ip_literal_must_match_the_assignment(self):
        with patch("public_hosting.socket.getaddrinfo") as resolver:
            self.assertEqual(dns_check(IP, IP), IP)
            resolver.assert_not_called()
        for candidate in ("9.9.9.9", "8.8.8.08", "127.0.0.1", "224.1.1.1", "::1"):
            with self.assertRaises(ValueError):
                dns_check(candidate, IP)
        for candidate in ("127.0.0.1", "224.1.1.1", "192.0.2.1"):
            with self.assertRaises(ValueError):
                dns_check(candidate, candidate)

    def test_curl_does_not_follow_redirect_or_disable_trust(self):
        output = "body\n200\t" + IP + "\t\ttext/html"
        with patch("public_hosting.subprocess.run", return_value=subprocess.CompletedProcess([], 0, output, "")) as run:
            self.assertEqual(fetch("https://" + DOMAIN, IP).status, 200)
            cmd = run.call_args.args[0]
            self.assertNotIn("-k", cmd)
            self.assertNotIn("--insecure", cmd)
            self.assertNotIn("--location", cmd)
            self.assertIn("--noproxy", cmd)
            self.assertEqual(cmd[1], "--disable")
        with patch("public_hosting.subprocess.run", return_value=subprocess.CompletedProcess([], 0, output.replace(IP, "9.9.9.9"), "")):
            with self.assertRaises(ValueError):
                fetch("https://" + DOMAIN, IP)

    def responses(self, online=True):
        origin = "https://" + DOMAIN
        def r(body="", status=200, redirect="", mime="text/html"):
            return Response(body, status, IP, redirect, mime)
        data = {
            "http://"+DOMAIN+"/": r(status=308, redirect=origin+"/"),
            origin+"/": r(status=302, redirect=origin+"/play/"),
            origin+"/play/": r('id="menu-play"'),
            origin+"/play/core.mjs": r("export {}", mime="text/javascript"),
        }
        for path in ("/.git/config", "/data/stats.json", "/dashboard.js"):
            data[origin+path] = r(status=404)
        if online:
            data.update({
                origin+"/online/": r('Research Race Online <a href="./solo.html">Solo</a><a href="./custom.html">Custom</a><a href="./multiplayer.html">Multiplayer</a>'),
                origin+"/online/solo.html": r('id="start"'),
                origin+"/online/multiplayer.html": r('id="join"'),
                origin+"/online/custom.html": r('id="custom-start"'),
                origin+"/online/app.mjs": r("export {}", mime="text/javascript"),
                origin+"/online/health": r(json.dumps({"ok": True, "catalogVersion": VERSION})),
                origin+"/online/me": r('{"player":null}'),
                origin+"/online/privacy-info": r('{"contact":"https://operator.example.org/contact"}'),
            })
        else:
            data[origin+"/online/health"] = r(status=404)
        return data

    def check(self, data, online=True, version=None):
        with patch("public_hosting.dns_check", return_value=IP), patch(
            "public_hosting.fetch", side_effect=lambda url, ip: data[url]
        ):
            verify(DOMAIN, IP, online, version)

    def test_both_editions(self):
        self.check(self.responses(), version=VERSION)
        data = self.responses()
        data["https://"+DOMAIN+"/online/health"] = Response(
            json.dumps({"ok": True, "catalogVersion": bundled_version()}), 200, IP, "", "application/json")
        self.check(data)
        with self.assertRaises(ValueError):
            self.check(self.responses())
        self.check(self.responses(False), online=False)

    def test_wrong_redirect_privacy_edition_and_private_file_fail(self):
        origin = "https://" + DOMAIN
        for path, replacement in (
            ("http://"+DOMAIN+"/", Response("", 308, IP, origin+":8443/", "")),
            (origin+"/", Response("", 302, IP, origin+"/online/", "")),
            (origin+"/online/health", Response('{"ok":true,"catalogVersion":"wrong"}', 200, IP, "", "")),
            (origin+"/online/privacy-info", Response('{"contact":null}', 200, IP, "", "")),
            (origin+"/online/", Response('Research Race Online <a href="./solo.html">Solo</a><a href="./custom.html">Custom</a>', 200, IP, "", "text/html")),
            (origin+"/online/solo.html", Response("Fallback menu", 200, IP, "", "text/html")),
            (origin+"/online/app.mjs", Response("Fallback menu", 200, IP, "", "text/html")),
            (origin+"/.git/config", Response("", 200, IP, "", "")),
        ):
            data = self.responses()
            data[path] = replacement
            with self.assertRaises(ValueError):
                self.check(data, version=VERSION)

    def test_lite_only_rejects_exposed_online_health(self):
        data = self.responses(False)
        data["https://"+DOMAIN+"/online/health"] = Response('{"ok":true}', 200, IP, "", "")
        with self.assertRaises(ValueError):
            self.check(data, online=False)


if __name__ == "__main__":
    unittest.main()
