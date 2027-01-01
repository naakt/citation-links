"""Read one complete release probe, including responses without Content-Length."""
import subprocess
import sys

LIMIT = 1024 * 1024


def main(url):
    with subprocess.Popen(
        ["curl", "-fsS", "--max-time", "15", "--max-filesize", str(LIMIT), url],
        stdout=subprocess.PIPE,
    ) as transfer:
        body = transfer.stdout.read(LIMIT + 1)
        if len(body) > LIMIT:
            transfer.kill()
            print("Release probe exceeds one MiB", file=sys.stderr)
            return 1
        status = transfer.wait()
        if status:
            return 1
        sys.stdout.buffer.write(body)
        return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
