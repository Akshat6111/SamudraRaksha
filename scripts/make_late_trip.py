"""Make one late trip on a demo boat, for a browser test of the control room.

Usage: python scripts/make_late_trip.py
Prints "TRIP_ID REG_NO". Remove it afterwards with scripts/remove_test_trips.py.
The boat is one of fisher2's, so no phone login and no seeded family hears of it.
"""

import sys

import psycopg
from local_env import require

BOAT = """
    select b.id, b.reg_no from public.boats b
    join public.harbours h on h.id = b.harbour_id
    where b.reg_no like 'DEMO-%' and h.state = 'Andhra Pradesh'
      and substring(b.reg_no from 6)::int % 2 = 0
      and not exists (select 1 from public.boat_family f where f.boat_id = b.id)
      and not exists (
        select 1 from public.trips t where t.boat_id = b.id and t.status in ('at_sea', 'overdue')
      )
    order by b.reg_no desc limit 1
"""


def main() -> None:
    """Start a trip that was due two hours ago, with one fix offshore, and mark it late."""
    (url,) = require("DATABASE_URL")
    with psycopg.connect(url) as conn:
        found = conn.execute(BOAT).fetchone()
        if found is None:
            sys.exit("no free demo boat")
        boat, reg_no = found
        trip = conn.execute(
            "insert into public.trips "
            "(boat_id, harbour_id, crew_count, depart_at, expected_return_at) "
            "select id, harbour_id, 4, now() - interval '30 hours', now() - interval '2 hours' "
            "from public.boats where id = %s returning id::text",
            (boat,),
        ).fetchone()[0]
        conn.execute(
            "insert into public.trip_fixes (trip_id, at, geom) values "
            "(%s, now() - interval '6 hours', "
            "extensions.st_setsrid(extensions.st_makepoint(83.9, 17.2), 4326))",
            (trip,),
        )
        # by hand, as a harbour officer would: the trigger opens the case and alerts
        conn.execute("update public.trips set status = 'overdue' where id = %s", (trip,))
    print(trip, reg_no)


if __name__ == "__main__":
    main()
