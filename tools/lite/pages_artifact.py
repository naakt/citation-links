"""Validate that the exact uploaded Pages artifact is visible, without logging metadata."""
import json
import sys


def exact_artifact(document, expected_name, expected_id):
    if not isinstance(document, dict) or type(expected_id) is not int or expected_id <= 0:
        return False
    artifacts = document.get("artifacts")
    if not isinstance(artifacts, list):
        return False
    matches = [art for art in artifacts if isinstance(art, dict) and art.get("name") == expected_name]
    if len(matches) != 1:
        return False
    artifact = matches[0]
    return (type(artifact.get("id")) is int and artifact["id"] == expected_id
            and artifact.get("expired") is False
            and type(artifact.get("size_in_bytes")) is int and artifact["size_in_bytes"] > 0)


def main():
    try:
        return 0 if exact_artifact(json.load(sys.stdin), sys.argv[1], int(sys.argv[2])) else 1
    except (ValueError, IndexError, TypeError):
        return 1


if __name__ == "__main__":
    sys.exit(main())
