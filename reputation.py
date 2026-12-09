"""Offline exact-host matching against the Polkadot phishing community list."""
import json
import os
import tempfile
from pathlib import Path
from urllib.request import urlopen

FEED = Path(__file__).resolve().parent / "data" / "phishing-feed.json"
SOURCE = "https://polkadot.js.org/phishing/all.json"


def parse(data):
    entries = json.loads(data.decode("utf-8"))["deny"]
    if not isinstance(entries, list) or not entries or not all(isinstance(x, str) and x for x in entries):
        raise ValueError("Invalid domain list")
    return frozenset(x.lower().rstrip(".") for x in entries)


if __name__ == "__main__":
    with urlopen(SOURCE, timeout=20) as stream:
        data = stream.read(8 * 1024 * 1024 + 1)
    if len(data) > 8 * 1024 * 1024:
        raise ValueError("Feed exceeds the size limit")
    hosts = parse(data)
    with tempfile.NamedTemporaryFile(dir=str(FEED.parent), delete=False) as pending:
        pending.write(data)
    try:
        os.replace(pending.name, str(FEED))
    finally:
        if os.path.exists(pending.name):
            os.unlink(pending.name)
    print("Updated {} hosts. Restart the server to load the new snapshot.".format(len(hosts)))
else:
    HOSTS = parse(FEED.read_bytes())
