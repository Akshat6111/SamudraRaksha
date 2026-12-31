"""Fail if the drift API is down, its worker has stopped or its sea data is old.

Run:  python scripts/check_api_health.py https://api.example.com
Used by ``.github/workflows/api-health.yml``; standard library only.
"""

import argparse
import json
import time
import urllib.request
from datetime import UTC, datetime, timedelta
from typing import Any

MAX_AGE = timedelta(hours=36)  # the file is made daily
TRIES = 3
RETRY_S = 30


def problems(health: dict[str, Any], now: datetime) -> list[str]:
    """What is wrong with a ``/health`` reply; an empty list means nothing."""
    found = []
    if not health.get("worker_alive"):
        found.append("the drift worker is not running")
    forcing = health.get("forcing")
    if not forcing:
        found.append("no current and wind data is loaded")
    elif "made_at" not in forcing:
        found.append("the current and wind data does not say when it was made")
    elif now - datetime.fromisoformat(forcing["made_at"]) > MAX_AGE:
        found.append(f"the current and wind data is from {forcing['made_at']}")
    return found


def fetch(url: str) -> dict[str, Any]:
    """The reply of ``/health``, tried a few times so one lost request raises no alarm."""
    for tried in range(1, TRIES + 1):
        try:
            with urllib.request.urlopen(f"{url.rstrip('/')}/health", timeout=30) as reply:
                return json.load(reply)
        except (OSError, ValueError):
            if tried == TRIES:
                raise
            time.sleep(RETRY_S)
    raise AssertionError("unreachable")


def main() -> None:
    """Check once and exit with an error if anything is wrong."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="where the API runs")
    found = problems(fetch(parser.parse_args().url), datetime.now(UTC))
    if found:
        raise SystemExit("unhealthy: " + "; ".join(found))
    print("healthy")


if __name__ == "__main__":
    main()
