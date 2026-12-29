"""Remove the trips a browser test made on the live project, with their cases and alerts.

Usage: python scripts/remove_test_trips.py TRIP_ID [TRIP_ID ...]

Only trips of demo boats can be removed. The append-only audit log is never touched.
"""

import sys
from pathlib import Path

import psycopg
from local_env import require

sys.path.append(str(Path(__file__).resolve().parents[1] / "api"))
from service.bucket import SupabaseBucket  # noqa: E402

DEMO_TRIPS = """
    select t.id from public.trips t join public.boats b on b.id = t.boat_id
    where t.id = any(%s::uuid[]) and b.reg_no like 'DEMO-%%'
"""


def remove_photos(paths: list[str]) -> None:
    """Delete sighting photos; the database refuses to delete stored files itself."""
    if not paths:
        return
    url, secret = require("SUPABASE_URL", "SUPABASE_SECRET_KEY")
    bucket = SupabaseBucket(url.rstrip("/"), secret, "sightings")
    for path in paths:
        bucket.delete(path)


def main(trip_ids: list[str]) -> None:
    """Delete the given demo trips in one transaction."""
    (url,) = require("DATABASE_URL")
    with psycopg.connect(url) as conn:
        trips = [row[0] for row in conn.execute(DEMO_TRIPS, (trip_ids,)).fetchall()]
        cases = [
            row[0]
            for row in conn.execute(
                "select id from public.cases where trip_id = any(%s)", (trips,)
            ).fetchall()
        ]
        photos = conn.execute(
            "select photo_path from public.sightings "
            "where case_id = any(%s) and photo_path is not null",
            (cases,),
        ).fetchall()
        remove_photos([row[0] for row in photos])
        conn.execute("delete from public.alerts where case_id = any(%s)", (cases,))
        conn.execute("delete from public.cases where id = any(%s)", (cases,))
        conn.execute("delete from public.trips where id = any(%s)", (trips,))
    print(f"removed {len(trips)} trips and {len(cases)} cases")


if __name__ == "__main__":
    main(sys.argv[1:])
