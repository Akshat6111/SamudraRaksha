"""The overdue check, the case it opens and who is alerted. Every change is rolled back.

Run from the repo root:  api/.venv/Scripts/python -m pytest supabase/tests
"""

import uuid
from collections.abc import Iterator
from datetime import datetime, timedelta
from types import SimpleNamespace

import psycopg
import pytest
from local_env import require
from psycopg.errors import CheckViolation, RaiseException
from test_rls import POINT, changed, one, seen, signed_in, user

AREA = "extensions.st_geomfromtext('POLYGON((85 15,85.5 15,85.5 15.5,85 15.5,85 15))', 4326)"


@pytest.fixture(scope="module")
def connection() -> Iterator[psycopg.Connection]:
    try:
        (url,) = require("DATABASE_URL")
    except SystemExit:
        pytest.skip("DATABASE_URL is not set: the overdue check was NOT tested")
    conn = psycopg.connect(url)
    try:
        yield conn
    finally:
        conn.rollback()
        conn.close()


@pytest.fixture
def db(connection: psycopg.Connection) -> Iterator[psycopg.Connection]:
    try:
        yield connection
    finally:
        connection.rollback()


def trip(
    db: psycopg.Connection,
    late_min: int = 60,
    fix_min: int | None = 300,
    area: bool = False,
    status: str = "at_sea",
) -> SimpleNamespace:
    """A boat of its own harbour, due ``late_min`` minutes ago, with a fix ``fix_min`` old."""
    tag = f"late-{uuid.uuid4().hex[:8]}"
    got = SimpleNamespace(tag=tag)
    got.harbour = str(
        one(
            db,
            f"insert into public.harbours (name, state, geom) values (%s, 'Odisha', {POINT}) "
            "returning id",
            tag,
        )
    )
    got.fisher, got.family = user(db, "fisher"), user(db, "family")
    got.officer, got.controller = user(db, "harbour_officer", got.harbour), user(db, "controller")
    got.boat = str(
        one(
            db,
            "insert into public.boats (owner_id, harbour_id, reg_no, name, leeway_class) "
            "values (%s, %s, %s, 'Test', 'SKIFF-1') returning id",
            got.fisher,
            got.harbour,
            tag,
        )
    )
    db.execute("insert into public.boat_family values (%s, %s)", (got.boat, got.family))
    got.id, got.depart, got.due = db.execute(
        "insert into public.trips (boat_id, harbour_id, crew_count, depart_at, "
        "expected_return_at, status, area) values (%s, %s, 4, now() - interval '30 hours', "
        f"now() - make_interval(mins => %s), %s, {AREA if area else 'null'}) "
        "returning id::text, depart_at, expected_return_at",
        (got.boat, got.harbour, late_min, status),
    ).fetchone()
    if fix_min is not None:
        fix(db, got, fix_min)
    return got


def fix(db: psycopg.Connection, made: SimpleNamespace, minutes_ago: int) -> None:
    db.execute(
        f"insert into public.trip_fixes (trip_id, at, geom) values "
        f"(%s, now() - make_interval(mins => %s), {POINT})",
        (made.id, minutes_ago),
    )


def check(db: psycopg.Connection) -> None:
    db.execute("select private.check_overdue()")


def status(db: psycopg.Connection, made: SimpleNamespace) -> str:
    return one(db, "select status from public.trips where id = %s", made.id)


def cases(db: psycopg.Connection, made: SimpleNamespace) -> list[tuple]:
    return db.execute(
        "select lkp_source, lkp_time, drift_start_latest, uncertainty_km, leeway_class, status, "
        "extensions.geometrytype(lkp) from public.cases where trip_id = %s",
        (made.id,),
    ).fetchall()


def alerts(db: psycopg.Connection, made: SimpleNamespace) -> list[tuple[str, str]]:
    """(user, kind) of this trip's alerts, without the real controllers in the database."""
    mine = [made.fisher, made.family, made.officer, made.controller]
    return [
        (str(who), kind)
        for who, kind in db.execute(
            "select a.user_id, a.kind from public.alerts a join public.cases c on c.id = a.case_id "
            "where c.trip_id = %s and a.user_id = any(%s::uuid[]) order by a.created_at",
            (made.id, mine),
        ).fetchall()
    ]


def test_a_late_boat_gets_one_case_and_one_alert_each(db: psycopg.Connection) -> None:
    made = trip(db)
    check(db)
    check(db)
    assert status(db, made) == "overdue"
    ((source, lkp_time, latest, radius, leeway, state, shape),) = cases(db, made)
    assert (source, latest, radius, leeway, state, shape) == (
        "last_fix", None, 1, "SKIFF-1", "open", "POINT",
    )  # fmt: skip
    assert lkp_time < made.due
    wanted = {made.fisher, made.family, made.officer, made.controller}
    assert sorted(alerts(db, made)) == sorted((who, "overdue") for who in wanted)


@pytest.mark.parametrize(
    ("late_min", "state"), [(29, "at_sea"), (-60, "at_sea"), (60, "returned"), (60, "planned")]
)
def test_no_case_before_the_grace_ends_or_without_a_boat_at_sea(
    db: psycopg.Connection, late_min: int, state: str
) -> None:
    made = trip(db, late_min=late_min, status=state)
    check(db)
    assert status(db, made) == state and cases(db, made) == []


def test_the_grace_period_is_the_trips_own(db: psycopg.Connection) -> None:
    made = trip(db, late_min=2)
    db.execute("update public.trips set grace_min = 0 where id = %s", (made.id,))
    check(db)
    assert status(db, made) == "overdue"
    with pytest.raises(CheckViolation):
        db.execute("update public.trips set grace_min = 181 where id = %s", (made.id,))


@pytest.mark.parametrize(
    ("area", "source", "radius", "shape"),
    [(True, "planned_area", 0, "POLYGON"), (False, "harbour", 20, "POINT")],
)
def test_without_a_fix_the_start_time_is_spread_over_the_trip(
    db: psycopg.Connection, area: bool, source: str, radius: float, shape: str
) -> None:
    made = trip(db, fix_min=None, area=area)
    fix(db, made, -600)  # a phone clock ten hours ahead: not used
    check(db)
    ((got_source, lkp_time, latest, got_radius, _, _, got_shape),) = cases(db, made)
    assert (got_source, got_radius, got_shape) == (source, radius, shape)
    assert (lkp_time, latest) == (made.depart, made.due)


def test_an_officer_who_escalates_early_gets_the_same_case_and_alerts(
    db: psycopg.Connection,
) -> None:
    made = trip(db, late_min=-600, fix_min=None, area=True)
    query = "update public.trips set status = 'overdue' where id = %s"
    with db.transaction():
        db.execute("set local role authenticated")
        db.execute(
            "select set_config('request.jwt.claims', json_build_object('sub', %s::text, "
            "'role', 'authenticated')::text, true)",
            (made.officer,),
        )
        assert db.execute(query, (made.id,)).rowcount == 1
        db.execute("reset role")
    ((_, _, latest, *_),) = cases(db, made)
    assert latest < made.due  # not yet due, so the drift cannot have started later than now
    assert len(alerts(db, made)) == 4


def test_a_returned_boat_is_announced_and_the_case_stays_open(db: psycopg.Connection) -> None:
    made = trip(db)
    check(db)
    back = "update public.trips set status = 'returned' where id = %s"
    db.execute(back, (made.id,))
    assert [kind for _, kind in alerts(db, made)].count("returned") == 4
    ((*_, state, _),) = cases(db, made)
    assert state == "open"
    # it was a mistake, then confirmed again: each change of news is told once
    db.execute("update public.trips set status = 'overdue' where id = %s", (made.id,))
    db.execute(back, (made.id,))
    mine = [kind for who, kind in alerts(db, made) if who == made.family]
    assert mine == ["overdue", "returned", "overdue", "returned"]
    assert len(cases(db, made)) == 1


@pytest.mark.parametrize("set_back", [False, True])
def test_a_cancelled_late_trip_is_announced_and_the_case_stays_open(
    db: psycopg.Connection, set_back: bool
) -> None:
    made = trip(db)
    check(db)
    if set_back:  # an officer called it a false alarm first
        db.execute("update public.trips set status = 'at_sea' where id = %s", (made.id,))
    cancel = "update public.trips set status = 'cancelled' where id = %s"
    assert changed(db, made.fisher, cancel, made.id) == 1
    # changed() undoes its own work, so cancel again to read the alerts
    db.execute(cancel, (made.id,))
    wanted = {made.fisher, made.family, made.officer, made.controller}
    told = [who for who, kind in alerts(db, made) if kind == "cancelled"]
    assert sorted(told) == sorted(wanted)
    ((*_, state, _),) = cases(db, made)
    assert state == "open"


def test_cancelling_a_trip_that_was_never_late_alerts_nobody(db: psycopg.Connection) -> None:
    made = trip(db, late_min=-600)
    db.execute("update public.trips set status = 'cancelled' where id = %s", (made.id,))
    assert alerts(db, made) == [] and cases(db, made) == []


def test_a_cancelled_trip_takes_fixes_only_while_its_case_is_open(db: psycopg.Connection) -> None:
    late, early = trip(db), trip(db, late_min=-600)
    check(db)
    for made in (late, early):
        db.execute("update public.trips set status = 'cancelled' where id = %s", (made.id,))
    send = f"insert into public.trip_fixes (trip_id, at, geom) values (%s, now(), {POINT})"
    assert changed(db, late.fisher, send, late.id) == 1
    assert changed(db, late.family, send, late.id) == 0
    assert changed(db, early.fisher, send, early.id) == 0  # never late, so no case
    db.execute("update public.cases set status = 'closed' where trip_id = %s", (late.id,))
    assert changed(db, late.fisher, send, late.id) == 0


def test_one_trip_that_fails_does_not_stop_the_others(db: psycopg.Connection) -> None:
    bad, good = trip(db), trip(db)
    db.execute(
        "create function private.refuse() returns trigger language plpgsql as "
        "$$ begin raise exception 'broken'; end $$"
    )
    db.execute(
        "create trigger refuse before insert on public.cases for each row "
        f"when (new.trip_id = '{bad.id}') execute function private.refuse()"
    )
    check(db)
    assert (status(db, bad), status(db, good)) == ("at_sea", "overdue")
    assert cases(db, bad) == [] and len(cases(db, good)) == 1


def test_each_person_reads_only_their_own_alerts(db: psycopg.Connection) -> None:
    one_, other = trip(db), trip(db)
    check(db)
    assert seen(db, one_.family, "alerts", "user_id") == {one_.family}
    assert seen(db, other.family, "alerts", "user_id") == {other.family}


def test_only_a_controller_changes_the_window_and_only_within_the_trip(
    db: psycopg.Connection,
) -> None:
    unknown, known = trip(db, fix_min=None), trip(db)
    check(db)
    case = one(db, "select id from public.cases where trip_id = %s", unknown.id)
    fixed = one(db, "select id from public.cases where trip_id = %s", known.id)
    narrow = "update public.cases set lkp_time = %s, drift_start_latest = %s where id = %s"
    hour = timedelta(hours=1)
    inside: tuple[datetime, datetime] = (unknown.depart + hour, unknown.due - hour)
    assert changed(db, unknown.controller, narrow, *inside, case) == 1
    for who in (unknown.fisher, unknown.family, unknown.officer):
        assert changed(db, who, narrow, *inside, case) == 0
    for window, key in [
        ((unknown.depart - hour, unknown.due), case),
        ((unknown.depart, unknown.due + hour), case),
        (inside, fixed),
    ]:
        with pytest.raises(RaiseException), db.transaction():
            db.execute(narrow, (*window, key))


@pytest.mark.parametrize(
    ("endpoint", "allowed"),
    [
        ("https://fcm.googleapis.com/fcm/send/abc", True),
        ("https://updates.push.services.mozilla.com/wpush/v2/abc", True),
        ("https://web.push.apple.com/abc", True),
        ("https://wns2-par02p.notify.windows.com/w/?token=abc", True),
        ("http://fcm.googleapis.com/fcm/send/abc", False),
        ("https://fcm.googleapis.com.evil.example/abc", False),
        ("https://fcm.googleapis.com@evil.example/abc", False),
        ("https://evil.example/https://fcm.googleapis.com/", False),
        ("https://169.254.169.254/latest", False),
    ],
)
def test_only_real_push_services_can_be_subscribed(
    db: psycopg.Connection, endpoint: str, allowed: bool
) -> None:
    query = (
        "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) "
        "values (%s, %s, 'k', 'a')"
    )
    args = (user(db, "family"), endpoint)
    if allowed:
        db.execute(query, args)
    else:
        with pytest.raises(CheckViolation):
            db.execute(query, args)


def test_alerts_are_claimed_once_and_only_by_the_server(db: psycopg.Connection) -> None:
    made = trip(db)
    check(db)
    mine = "select count(*) from public.claim_alerts(1000) where user_id = %s"
    assert one(db, mine, made.family) == 1
    assert one(db, mine, made.family) == 0  # claimed a moment ago
    db.execute("update public.alerts set claimed_at = now() - interval '5 minutes'")
    assert one(db, mine, made.family) == 1
    db.execute("update public.alerts set claimed_at = null, attempts = 5")
    assert one(db, mine, made.family) == 0
    for role in ("anon", "authenticated"):
        allowed = one(
            db, "select has_function_privilege(%s, 'public.claim_alerts(integer)', 'execute')", role
        )
        assert allowed is False


def send(
    db: psycopg.Connection, made: SimpleNamespace, minutes_ago: int, drifting: bool = False
) -> None:
    db.execute(
        "insert into public.trip_fixes (trip_id, at, geom, drifting) values (%s, "
        "now() - make_interval(mins => %s), extensions.st_setsrid("
        "extensions.st_makepoint(86.5, 19.5), 4326), %s)",
        (made.id, minutes_ago, drifting),
    )


def start(db: psycopg.Connection, made: SimpleNamespace) -> tuple:
    """Where and when the case's drift starts."""
    return db.execute(
        "select extensions.st_x(lkp), lkp_time, drift_start_latest, lkp_source, uncertainty_km "
        "from public.cases where trip_id = %s",
        (made.id,),
    ).fetchone()


def positions_told(db: psycopg.Connection, made: SimpleNamespace) -> list[bool]:
    """The ``drifting`` of each new-position alert to this trip's controller."""
    return [
        row[0]
        for row in db.execute(
            "select (a.payload ->> 'drifting')::boolean from public.alerts a "
            "join public.cases c on c.id = a.case_id where c.trip_id = %s and a.user_id = %s "
            "and a.kind = 'new_fix' order by a.created_at",
            (made.id, made.controller),
        ).fetchall()
    ]


@pytest.mark.parametrize(("fix_min", "area"), [(300, False), (None, False), (None, True)])
def test_a_newer_fix_moves_the_case_and_tells_the_controllers(
    db: psycopg.Connection, fix_min: int | None, area: bool
) -> None:
    made = trip(db, fix_min=fix_min, area=area)
    check(db)
    with signed_in(db, made.fisher):  # as the phone does, under row-level security
        send(db, made, 10)
        db.execute("reset role")
        x, when, latest, source, radius = start(db, made)
        assert (x, latest, source, radius) == (86.5, None, "last_fix", 1)
        assert when == one(db, "select now() - interval '10 minutes'")
        assert positions_told(db, made) == [False]
        others = one(
            db,
            "select count(*) from public.alerts "
            "where kind = 'new_fix' and user_id = any(%s::uuid[])",
            [made.fisher, made.family, made.officer],
        )
        assert others == 0


@pytest.mark.parametrize("minutes_ago", [400, -600])
def test_an_old_or_future_fix_does_not_move_the_case(
    db: psycopg.Connection, minutes_ago: int
) -> None:
    made = trip(db)
    check(db)
    before = start(db, made)
    send(db, made, minutes_ago)
    assert start(db, made) == before and positions_told(db, made) == []


def test_a_closed_case_is_not_moved(db: psycopg.Connection) -> None:
    made = trip(db)
    check(db)
    db.execute("update public.cases set status = 'closed' where trip_id = %s", (made.id,))
    before = start(db, made)
    send(db, made, 10)
    assert start(db, made) == before and positions_told(db, made) == []


def test_new_positions_are_told_at_most_every_half_hour(db: psycopg.Connection) -> None:
    made = trip(db)
    check(db)
    send(db, made, 50)
    send(db, made, 40)  # under power again: quiet
    send(db, made, 30, drifting=True)  # first news of drifting: at once
    send(db, made, 20, drifting=True)
    send(db, made, 15)
    assert positions_told(db, made) == [False, True]
    assert start(db, made)[1] == one(db, "select now() - interval '15 minutes'")  # still moved
    db.execute("update public.alerts set created_at = created_at - interval '31 minutes'")
    send(db, made, 5, drifting=True)
    assert positions_told(db, made) == [False, True, True]


def test_a_new_position_does_not_repeat_the_overdue_alert(db: psycopg.Connection) -> None:
    made = trip(db)
    check(db)
    send(db, made, 10)
    db.execute("update public.trips set status = 'at_sea' where id = %s", (made.id,))
    db.execute("update public.trips set status = 'overdue' where id = %s", (made.id,))
    assert [kind for who, kind in alerts(db, made) if who == made.controller] == [
        "overdue",
        "new_fix",
    ]


def test_new_alerts_ask_for_a_push_at_once(db: psycopg.Connection) -> None:
    if not one(db, "select count(*) from vault.secrets where name in ('push_url', 'push_token')"):
        pytest.skip("scripts/push_setup.py has not run: the push request was NOT tested")
    # rolled back with the rest, so nothing is really sent
    queued = "select count(*) from net.http_request_queue where url like '%%/send-push'"
    before = one(db, queued)
    made = trip(db)
    db.execute("update public.trips set status = 'overdue' where id = %s", (made.id,))
    assert one(db, queued) > before


def test_the_check_is_scheduled_every_five_minutes(db: psycopg.Connection) -> None:
    got = db.execute(
        "select schedule, command, active from cron.job where jobname = 'overdue-check'"
    ).fetchone()
    assert got[0] == "*/5 * * * *" and got[2]
    assert "check_overdue" in got[1] and "request_push" in got[1]
