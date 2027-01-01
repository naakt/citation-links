"""Read one complete release probe, including responses without Content-Length."""
import subprocess
import sys

LIMIT = 1024 * 1024


def read_probe(url, *, with_status=False):
    command = ["curl", "-fsS", "--max-time", "15", "--max-filesize", str(LIMIT)]
    budget = LIMIT
    if with_status:
        command.extend(["--write-out", "\n%{http_code}"])
        budget += 4
    with subprocess.Popen([*command, url], stdout=subprocess.PIPE) as transfer:
        body = transfer.stdout.read(budget + 1)
        if len(body) > budget:
            transfer.kill()
            raise ValueError("Release probe exceeds one MiB")
        if transfer.wait():
            raise ValueError("Incomplete release probe")
    return body


if __name__ == "__main__":
    try:
        sys.stdout.buffer.write(read_probe(sys.argv[1]))
    except (OSError, ValueError) as error:
        sys.exit(str(error))
