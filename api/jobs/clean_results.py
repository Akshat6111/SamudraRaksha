"""Daily job: delete old drift results so Storage does not fill.

Run from ``api/``:  python -m jobs.clean_results [--dry-run]
The database names the files (``public.stale_drift_results``): it keeps the latest 3 finished
runs of every case. Needs ``SUPABASE_URL`` and ``SUPABASE_SECRET_KEY``.
"""

import argparse
import os

import httpx
from service.bucket import SupabaseBucket

KEEP = 3


def clean(
    url: str, key: str, client: httpx.Client | None = None, dry_run: bool = False
) -> tuple[list[str], int]:
    """Delete the stale files; return their names and how many could not be deleted."""
    client = client or httpx.Client(timeout=60)
    reply = client.post(
        f"{url}/rest/v1/rpc/stale_drift_results", json={"keep": KEEP}, headers={"apikey": key}
    )
    reply.raise_for_status()
    names = reply.json()
    failed = 0
    if not dry_run:
        bucket = SupabaseBucket(url, key, client=client)
        for name in names:
            try:
                bucket.delete(name)
            except httpx.HTTPError as error:
                print(f"could not delete {name}: {type(error).__name__}")
                failed += 1
    return names, failed


def main() -> None:
    """Clean once and report."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="only count")
    args = parser.parse_args()
    url, key = os.environ["SUPABASE_URL"].rstrip("/"), os.environ["SUPABASE_SECRET_KEY"]
    names, failed = clean(url, key, dry_run=args.dry_run)
    what = "would delete" if args.dry_run else "deleted"
    print(f"{what} {len(names) - failed} old drift result files")
    if failed:
        raise SystemExit(f"{failed} files could not be deleted")


if __name__ == "__main__":
    main()
