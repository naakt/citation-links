"""Validate the exact generated walkthrough files before publishing them."""
import json
from pathlib import Path
import subprocess
import sys

MEDIA_NAMES = frozenset({"walkthrough.mp4", "walkthrough-preview.gif"})
MAX_BYTES = 10 * 1024 * 1024


def probe(path):
    result = subprocess.run(
        ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", str(path)],
        check=True, capture_output=True, text=True, timeout=30
    )
    return json.loads(result.stdout)


def verify_media(directory, *, exact=True):
    directory = Path(directory)
    if directory.is_symlink() or not directory.is_dir():
        raise ValueError("Invalid generated walkthrough directory")
    if exact and {p.name for p in directory.iterdir()} != MEDIA_NAMES:
        raise ValueError("Unexpected generated walkthrough files")
    for name in sorted(MEDIA_NAMES):
        path = directory / name
        if path.is_symlink() or not path.is_file() or not 256 <= path.stat().st_size <= MAX_BYTES:
            raise ValueError("Missing or oversized walkthrough asset")
        with path.open("rb") as file:
            header = file.read(12)
        if name.endswith(".mp4") and header[4:8] != b"ftyp":
            raise ValueError("Invalid MP4 signature")
        if name.endswith(".gif") and header[:6] not in (b"GIF87a", b"GIF89a"):
            raise ValueError("Invalid GIF signature")
        info = probe(path)
        streams = info.get("streams", [])
        if len(streams) != 1 or streams[0].get("codec_type") != "video":
            raise ValueError("Expected one silent video stream")
        stream = streams[0]
        if stream.get("codec_name") != ("h264" if name.endswith(".mp4") else "gif"):
            raise ValueError("Unexpected video codec")
        if not (500 <= stream["width"] <= 1440 and 280 <= stream["height"] <= 1200):
            raise ValueError("Unexpected media dimensions")
        duration = float(info["format"]["duration"])
        if not 30 <= duration <= 100:
            raise ValueError("Unexpected walkthrough duration")
        print(f"{name}: {path.stat().st_size:,} bytes, {stream['width']}x{stream['height']}, {duration:.1f} seconds")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: walkthrough_media.py OUTPUT_DIRECTORY")
    verify_media(sys.argv[1])
