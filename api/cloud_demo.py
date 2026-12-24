"""The whole search flow against a running API, with real logins and the real daily forcing.

Run from the repo root:  python api/cloud_demo.py https://<app>.onrender.com
The two cases are made up (a boat last seen 24 h ago in the Bay of Bengal); the currents and wind
are the live forecast file, and the login is the demo controller. It waits for a sleeping server,
times each drift as a user would see it, and removes everything it made. Needs
requirements-dev.txt and the Supabase settings in ``.env``. Stop any local server first: it would
take jobs from the same queue.
"""

import argparse
import sys
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
from service.bucket import SupabaseBucket
from smoke import _case_with_track, flow

sys.path.append(str(Path(__file__).parent / "tests"))  # for the database helpers

from database import Scratch, setting

WAKE_LIMIT_S = 300.0
POLL_S = 1.0
TIMEOUT_S = 120.0


def wait_until_ready(api: httpx.Client) -> dict:
    """The health reply, once the server is awake and has loaded the currents and wind."""
    began = time.monotonic()
    while time.monotonic() - began < WAKE_LIMIT_S:
        try:
            health = api.get("/health").raise_for_status().json()
        except (httpx.HTTPError, ValueError):  # asleep, starting, or a "waking up" page
            health = {}
        if health.get("forcing") and health.get("worker_alive"):
            print(f"server ready after {time.monotonic() - began:.1f} s")
            return health
        time.sleep(2)
    raise SystemExit(f"the server was not ready within {WAKE_LIMIT_S:.0f} s")


def sign_in(email: str) -> str:
    """A Supabase access token for one of the demo logins."""
    reply = httpx.post(
        f"{setting('SUPABASE_URL').rstrip('/')}/auth/v1/token",
        params={"grant_type": "password"},
        headers={"apikey": setting("SUPABASE_PUBLISHABLE_KEY")},
        json={"email": email, "password": setting("DEMO_PASSWORD")},
        timeout=TIMEOUT_S,
    )
    reply.raise_for_status()
    return reply.json()["access_token"]


def main() -> None:
    """Open two cases, run the flow on each, print the times and clean up."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url", help="where the API runs")
    url = parser.parse_args().url.rstrip("/")
    with httpx.Client(base_url=url, timeout=TIMEOUT_S) as api:
        health = wait_until_ready(api)
        print(f"forcing made {health['forcing'].get('made_at', 'at an unknown time')}")
        api.headers["Authorization"] = f"Bearer {sign_in('demo-controller@example.com')}"
        _run(api)


def _run(api: httpx.Client) -> None:
    scratch = Scratch()
    bucket = SupabaseBucket(setting("SUPABASE_URL").rstrip("/"), setting("SUPABASE_SECRET_KEY"))
    now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
    lost = now - timedelta(hours=24)
    try:
        cases = {
            "physics": scratch.case(15.0, 85.0, lost),
            "ai": _case_with_track(scratch, lost),
        }
        print(f"case opened: last known 15.0 N 85.0 E at {lost:%d %b %H:%M} UTC, 72 h drift")
        times = {mode: flow(api, case, mode, POLL_S)[0] for mode, case in cases.items()}
        print("job times: " + ", ".join(f"{mode} {s:.1f} s" for mode, s in times.items()))
    finally:
        query = "select id::text from public.jobs where case_id = any(%s::uuid[])"
        for (job,) in scratch.sql(query, scratch.cases):
            bucket.delete(f"{job}.npz")
        scratch.close()
        print("test rows and files removed")


if __name__ == "__main__":
    main()
