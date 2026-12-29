# ruff: noqa: F811  (pytest fixtures are imported, then named as arguments)
"""What the control room may read and do. Every change is rolled back.

Run from the repo root:  api/.venv/Scripts/python -m pytest supabase/tests
"""

import json
import uuid
from types import SimpleNamespace

import psycopg
import pytest
from psycopg.errors import InsufficientPrivilege, InvalidParameterValue, RaiseException
from test_overdue import alerts, check, connection, db, status, trip  # noqa: F401
from test_rls import one, seen, signed_in, user

SQUARE = [[15.0, 85.0], [15.0, 85.2], [15.2, 85.2], [15.2, 85.0]]
CLOSE = "select public.close_case(%s, %s, %s)"
REOPEN = "select public.reopen_case(%s)"
SEND = "select public.send_plan(%s, now(), %s::jsonb)"


def acting(db: psycopg.Connection, who: str, query: str, *args: object) -> object:
    """Run one call as the website would and keep its effects for the test to read."""
    with db.transaction():
        db.execute("set local role authenticated")
        claims = json.dumps({"sub": who, "role": "authenticated"})
        db.execute("select set_config('request.jwt.claims', %s, true)", (claims,))
        row = db.execute(query, args).fetchone()
        db.execute("reset role")
    return row[0] if row else None


def late(db: psycopg.Connection, **how: object) -> SimpleNamespace:
    made = trip(db, **how)
    check(db)
    made.case = one(db, "select id::text from public.cases where trip_id = %s", made.id)
    return made


def case_status(db: psycopg.Connection, case: str) -> str:
    return one(db, "select status from public.cases where id = %s", case)


def team(db: psycopg.Connection) -> SimpleNamespace:
    searcher = user(db, "searcher")
    key = str(
        one(db, "insert into public.teams (name) values (%s) returning id", str(uuid.uuid4()))
    )
    db.execute("insert into public.team_members values (%s, %s)", (key, searcher))
    return SimpleNamespace(id=key, searcher=searcher)


def plan(*teams: SimpleNamespace, corners: list = SQUARE) -> str:
    return json.dumps(
        [{"team_id": t.id, "corners": corners, "pod": 0.6, "success": 0.3} for t in teams]
    )


def zones(db: psycopg.Connection, case: str) -> list[tuple]:
    return db.execute(
        "select team_id::text, zone, status from public.assignments where case_id = %s "
        "order by created_at, zone",
        (case,),
    ).fetchall()


def report_sortie(
    db: psycopg.Connection, made: SimpleNamespace, by: str, team_id: str | None
) -> str:
    key = str(uuid.uuid4())
    db.execute(
        "insert into public.search_sorties (case_id, id, team_id, corners, pod, done_at, "
        "reported_by) values (%s, %s, %s, %s::jsonb, 0.6, now(), %s)",
        (made.case, key, team_id, json.dumps(SQUARE), by),
    )
    return key


def test_a_controller_reads_runs_and_every_alert_of_a_case(db: psycopg.Connection) -> None:
    made = late(db)
    db.execute(
        "insert into public.jobs (kind, case_id, hours) values ('test-read', %s, 24)", (made.case,)
    )
    assert made.case in seen(db, made.controller, "jobs", "case_id")
    assert {made.family, made.fisher} <= seen(db, made.controller, "alerts", "user_id")
    for who in (made.family, made.fisher, made.officer):
        assert seen(db, who, "jobs", "case_id") == set()
        assert seen(db, who, "alerts", "user_id") == {who}


def test_the_tables_the_control_room_watches_are_published(db: psycopg.Connection) -> None:
    got = db.execute(
        "select tablename from pg_publication_tables "
        "where pubname = 'supabase_realtime' and schemaname = 'public'"
    ).fetchall()
    wanted = {"cases", "trips", "trip_fixes", "jobs", "assignments", "search_sorties"}
    assert wanted | {"sightings", "alerts"} <= {r[0] for r in got}


@pytest.mark.parametrize(
    ("outcome", "state"), [("returned", "returned"), ("cancelled", "cancelled")]
)
def test_closing_a_late_case_ends_the_trip_tells_everyone_and_is_logged(
    db: psycopg.Connection, outcome: str
) -> None:
    made = late(db)
    acting(db, made.controller, CLOSE, made.case, outcome, "  phoned  ")
    assert (status(db, made), case_status(db, made.case)) == (outcome, "closed")
    told = {who for who, kind in alerts(db, made) if kind == outcome}
    assert told == {made.fisher, made.family, made.officer, made.controller}
    got = db.execute(
        "select actor::text, action, reason from public.audit_log where case_id = %s", (made.case,)
    ).fetchall()
    assert got == [(made.controller, "close case", f"{outcome}: phoned")]


def test_cancelling_a_concern_leaves_a_boat_that_is_not_late_at_sea(db: psycopg.Connection) -> None:
    made = trip(db, late_min=-600)
    made.case = str(
        acting(db, made.family, "select public.report_problem(%s, %s, '')", made.id, "no_contact")
    )
    acting(db, made.controller, CLOSE, made.case, "cancelled", "")
    assert (status(db, made), case_status(db, made.case)) == ("at_sea", "closed")


def test_reopening_brings_the_late_boat_back_and_tells_again(db: psycopg.Connection) -> None:
    made = late(db)
    acting(db, made.controller, CLOSE, made.case, "returned", "")
    acting(db, made.controller, REOPEN, made.case)
    assert (status(db, made), case_status(db, made.case)) == ("overdue", "open")
    assert one(db, "select returned_at from public.trips where id = %s", made.id) is None
    assert [kind for who, kind in alerts(db, made) if who == made.family] == [
        "overdue",
        "returned",
        "overdue",
    ]
    assert one(db, "select count(*) from public.cases where trip_id = %s", made.id) == 1


def test_a_case_cannot_be_reopened_once_the_boat_has_gone_out_again(db: psycopg.Connection) -> None:
    made = late(db)
    acting(db, made.controller, CLOSE, made.case, "returned", "")
    db.execute(
        "insert into public.trips (boat_id, harbour_id, crew_count, depart_at, expected_return_at) "
        "values (%s, %s, 3, now(), now() + interval '5 hours')",
        (made.boat, made.harbour),
    )
    with pytest.raises(RaiseException), signed_in(db, made.controller):
        db.execute(REOPEN, (made.case,))


def test_closing_twice_or_with_a_wrong_outcome_is_refused(db: psycopg.Connection) -> None:
    made = late(db)
    with pytest.raises(InvalidParameterValue), signed_in(db, made.controller):
        db.execute(CLOSE, (made.case, "found", ""))
    acting(db, made.controller, CLOSE, made.case, "returned", "")
    with pytest.raises(RaiseException), signed_in(db, made.controller):
        db.execute(CLOSE, (made.case, "returned", ""))


def test_only_a_controller_may_close_reopen_send_or_see_a_phone(db: psycopg.Connection) -> None:
    made, crew = late(db), team(db)
    for who in (made.fisher, made.family, made.officer, crew.searcher, user(db, "admin"), None):
        for query, args in (
            (CLOSE, (made.case, "returned", "")),
            (REOPEN, (made.case,)),
            (SEND, (made.case, plan(crew))),
            ("select public.owner_phone(%s)", (made.boat,)),
        ):
            with pytest.raises(InsufficientPrivilege), signed_in(db, who):
                db.execute(query, args)


def test_a_controller_gets_the_owners_number(db: psycopg.Connection) -> None:
    made = trip(db)
    db.execute("update auth.users set phone = %s where id = %s", ("910000009999", made.fisher))
    got = acting(db, made.controller, "select public.owner_phone(%s)", made.boat)
    assert got == "910000009999"


def test_a_new_plan_replaces_the_zones_not_yet_searched(db: psycopg.Connection) -> None:
    made, a, b = late(db), team(db), team(db)
    acting(db, made.controller, SEND, made.case, plan(a, b))
    assert zones(db, made.case) == [(a.id, "A", "assigned"), (b.id, "B", "assigned")]
    assert made.case in seen(db, b.searcher, "cases", "id")
    acting(db, made.controller, SEND, made.case, plan(a))
    live = [z for z in zones(db, made.case) if z[2] == "assigned"]
    assert live == [(a.id, "A", "assigned")]
    assert seen(db, b.searcher, "cases", "id") == set()


@pytest.mark.parametrize("bad", ["[]", "{}", '[{"pod": 0.5, "success": 0.1}]'])
def test_a_plan_with_no_usable_zone_is_refused_whole(db: psycopg.Connection, bad: str) -> None:
    made, a = late(db), team(db)
    acting(db, made.controller, SEND, made.case, plan(a))
    with pytest.raises(InvalidParameterValue), signed_in(db, made.controller):
        db.execute(SEND, (made.case, bad))
    assert zones(db, made.case) == [(a.id, "A", "assigned")]


@pytest.mark.parametrize("by_team", [True, False])
def test_a_report_marks_the_zone_searched_and_withdrawing_it_reopens(
    db: psycopg.Connection, by_team: bool
) -> None:
    made, a = late(db), team(db)
    acting(db, made.controller, SEND, made.case, plan(a))
    reporter = a.searcher if by_team else made.controller
    key = report_sortie(db, made, reporter, a.id if by_team else None)
    assert zones(db, made.case) == [(a.id, "A", "done")]
    db.execute(
        "update public.search_sorties set withdrawn_at = now(), withdrawn_by = %s, "
        "withdraw_reason = 'wrong' where case_id = %s and id = %s",
        (made.controller, made.case, key),
    )
    assert zones(db, made.case) == [(a.id, "A", "assigned")]
