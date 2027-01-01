"""Check the Online API responses used by release.sh."""
import json
import subprocess
import sys

from public_hosting import bundled_version, require, check_anonymous_player, check_catalog_health


def read_object(url):
    response = subprocess.run(
        ["curl", "-fsS", "--max-time", "15", "--max-filesize", "1048576",
         "--write-out", "\n%{http_code}", url],
        stdout=subprocess.PIPE, check=True,
    )
    body, _, status = response.stdout.rpartition(b"\n")
    require(status == b"200", f"Expected HTTP 200 from {url}")
    data = json.loads(body)
    require(isinstance(data, dict), f"Expected a JSON object from {url}")
    return data


def verify(origin, version):
    check_anonymous_player(read_object(origin + "/online/me"))
    check_catalog_health(read_object(origin + "/online/health"), version or bundled_version())


if __name__ == "__main__":
    try:
        verify(sys.argv[1], sys.argv[2])
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        sys.exit(f"Online release check failed: {error}")
