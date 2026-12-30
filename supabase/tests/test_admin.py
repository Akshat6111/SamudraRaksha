# ruff: noqa: F811  (pytest fixtures are imported, then named as arguments)
"""The admin's rules. Where a migration is not applied yet, these tests apply it inside their own
transaction; everything is rolled back either way.

Run from the repo root:  api/.venv/Scripts/python -m pytest supabase/tests/test_admin.py
"""

from collections.abc import Iterator
from types import SimpleNamespace

import psycopg
import pytest
from local_env import ROOT, require
from psycopg.errors import (
    CheckViolation,
    InsufficientPrivilege,
    InvalidParameterValue,
    ObjectNotInPrerequisiteState,
)
from test_control import acting
from test_rls import changed, one, seen, side, signed_in, user

MIGRATIONS = ROOT / "supabase" / "migrations"
# each file, with a query that finds something it adds
ADDS = {
    "20261230000200_admin_manage.sql": "to_regprocedure('public.admin_people()')",
    "20261230000300_hold_while_out.sql": "to_regprocedure('private.is_boat_busy(uuid)')",
}


@pytest.fixture(scope="module")
def db() -> Iterator[psycopg.Connection]:
    try:
        (url,) = require("DATABASE_URL")
    except SystemExit:
        pytest.skip("DATABASE_URL is not set: the admin rules were NOT tested")
    conn = psycopg.connect(url)
    try:
        # never wait behind the live app's own locks, and never make it wait long behind ours
        conn.execute("set local lock_timeout = '5s'")
        for file, added in ADDS.items():
            if one(conn, f"select {added}") is None:
                conn.execute((MIGRATIONS / file).read_text(encoding="utf-8"))
        yield conn
    finally:
        conn.rollback()
        conn.close()


@pytest.fixture(scope="module")
def world(db: psycopg.Connection) -> SimpleNamespace:
    return SimpleNamespace(a=side(db, "adm"), admin=user(db, "admin"))


@pytest.fixture(autouse=True)
def undo(db: psycopg.Connection) -> Iterator[None]:
    db.execute("savepoint each_test")
    yield
    db.execute("rollback to savepoint each_test")


def role_of(db: psycopg.Connection, who: str) -> str:
    return one(db, "select role::text from public.profiles where id = %s", who)


def refused(db: psycopg.Connection, who: str, error: type, query: str, *args: object) -> None:
    with pytest.raises(error), db.transaction():
        acting(db, who, query, *args)


def settle(db: psycopg.Connection, mine: SimpleNamespace) -> None:
    """Bring the boat in and close its case, so that its people may be disabled."""
    db.execute("update public.trips set status = 'returned' where id = %s", (mine.trip,))
    db.execute("update public.cases set status = 'closed' where id = %s", (mine.case,))


DISABLE = "select public.admin_set_person_disabled(%s, %s)"
BOAT = "select public.admin_save_boat(%s, %s, %s, %s, 'Fibre, outboard')"
HARBOUR = "select public.admin_save_harbour(%s, %s, 'Odisha', %s, %s, '+91 00000 00101')"


def test_an_admin_reads_people_and_boats(db: psycopg.Connection, world: SimpleNamespace) -> None:
    assert {world.a.fisher, world.a.officer, world.admin} <= seen(db, world.admin, "profiles", "id")
    assert world.a.boat in seen(db, world.admin, "boats", "id")
    with signed_in(db, world.admin):
        ids = {str(r[0]) for r in db.execute("select id from public.admin_people()").fetchall()}
    assert world.a.family in ids


@pytest.mark.parametrize("who", ["fisher", "family", "officer", "searcher"])
def test_nobody_else_may_use_the_admin_calls(
    db: psycopg.Connection, world: SimpleNamespace, who: str
) -> None:
    person = getattr(world.a, who)
    refused(db, person, InsufficientPrivilege, "select * from public.admin_people()")
    refused(db, person, InsufficientPrivilege, DISABLE, world.a.family, True)
    refused(db, person, InsufficientPrivilege, BOAT, None, "X-1", world.a.fisher, world.a.harbour)
    refused(db, person, InsufficientPrivilege, HARBOUR, None, "Nowhere", 19.0, 85.0)
    refused(
        db,
        person,
        InsufficientPrivilege,
        "select public.admin_update_profile(%s, 'me', 'admin', null)",
        person,
    )


def test_a_signed_out_visitor_cannot_call_them(
    db: psycopg.Connection, world: SimpleNamespace
) -> None:
    with signed_in(db, None), pytest.raises(InsufficientPrivilege):
        db.execute("select * from public.admin_people()")


def test_disabling_takes_access_away_and_enabling_gives_it_back(
    db: psycopg.Connection, world: SimpleNamespace
) -> None:
    officer = world.a.officer
    settle(db, world.a)
    assert seen(db, officer, "trips", "id") == {world.a.trip}
    acting(db, world.admin, DISABLE, officer, True)
    assert role_of(db, officer) == "public"
    assert seen(db, officer, "trips", "id") == set()
    acting(db, world.admin, DISABLE, officer, True)  # twice changes nothing
    acting(db, world.admin, DISABLE, officer, False)
    assert role_of(db, officer) == "harbour_officer"
    assert seen(db, officer, "trips", "id") == {world.a.trip}


def test_an_edit_does_not_enable_a_disabled_person(
    db: psycopg.Connection, world: SimpleNamespace
) -> None:
    settle(db, world.a)
    acting(db, world.admin, DISABLE, world.a.searcher, True)
    acting(
        db,
        world.admin,
        "select public.admin_update_profile(%s, 'New name', 'family', null)",
        world.a.searcher,
    )
    assert role_of(db, world.a.searcher) == "public"
    acting(db, world.admin, DISABLE, world.a.searcher, False)
    assert role_of(db, world.a.searcher) == "family"


def test_an_admin_cannot_lock_themself_out(db: psycopg.Connection, world: SimpleNamespace) -> None:
    refused(db, world.admin, InvalidParameterValue, DISABLE, world.admin, True)
    refused(
        db,
        world.admin,
        InvalidParameterValue,
        "select public.admin_update_profile(%s, 'Me', 'fisher', null)",
        world.admin,
    )


def test_boats_and_harbours_are_saved_and_logged(
    db: psycopg.Connection, world: SimpleNamespace
) -> None:
    harbour = acting(db, world.admin, HARBOUR, None, "Admin test harbour", 19.3, 84.9)
    boat = acting(db, world.admin, BOAT, None, "ADMIN-TEST-1", world.a.fisher, harbour)
    acting(db, world.admin, BOAT, boat, "ADMIN-TEST-2", world.a.fisher, harbour)
    assert one(db, "select reg_no from public.boats where id = %s", boat) == "ADMIN-TEST-2"
    logged = db.execute(
        "select action from public.audit_log where actor = %s order by id", (world.admin,)
    ).fetchall()
    assert [r[0] for r in logged] == ["add harbour", "add boat", "change boat"]
    refused(db, world.admin, InvalidParameterValue, HARBOUR, None, "No place", None, None)
    refused(db, world.admin, InvalidParameterValue, HARBOUR, None, "Off the map", 99.0, 0.0)


@pytest.mark.parametrize(
    ("call", "item"),
    [("admin_set_boat_disabled", "boat"), ("admin_set_harbour_disabled", "harbour")],
)
def test_no_new_trip_for_a_disabled_boat_or_harbour(
    db: psycopg.Connection, world: SimpleNamespace, call: str, item: str
) -> None:
    db.execute("update public.trips set status = 'returned' where id = %s", (world.a.trip,))
    acting(db, world.admin, f"select public.{call}(%s, true)", getattr(world.a, item))
    start = (
        "insert into public.trips (boat_id, harbour_id, crew_count, depart_at, "
        "expected_return_at) values (%s, %s, 2, now(), now() + interval '6 hours') returning id"
    )
    refused(db, world.a.fisher, CheckViolation, start, world.a.boat, world.a.harbour)
    acting(db, world.admin, f"select public.{call}(%s, false)", getattr(world.a, item))
    assert acting(db, world.a.fisher, start, world.a.boat, world.a.harbour)


@pytest.mark.parametrize("who", ["fisher", "family", "officer", "searcher"])
def test_nobody_in_an_open_case_can_be_disabled(
    db: psycopg.Connection, world: SimpleNamespace, who: str
) -> None:
    person = getattr(world.a, who)
    refused(db, world.admin, ObjectNotInPrerequisiteState, DISABLE, person, True)
    settle(db, world.a)
    acting(db, world.admin, DISABLE, person, True)
    assert role_of(db, person) == "public"


@pytest.mark.parametrize("status", ["at_sea", "overdue"])
def test_a_fisher_with_a_boat_out_cannot_be_disabled(
    db: psycopg.Connection, world: SimpleNamespace, status: str
) -> None:
    settle(db, world.a)
    db.execute("update public.trips set status = %s where id = %s", (status, world.a.trip))
    db.execute("update public.cases set status = 'closed' where trip_id = %s", (world.a.trip,))
    refused(db, world.admin, ObjectNotInPrerequisiteState, DISABLE, world.a.fisher, True)


def test_the_admin_role_cannot_be_given(db: psycopg.Connection, world: SimpleNamespace) -> None:
    update = "select public.admin_update_profile(%s, 'Name', 'admin', null)"
    refused(db, world.admin, InsufficientPrivilege, update, world.a.family)
    refused(
        db,
        world.admin,
        InsufficientPrivilege,
        "update public.profiles set role = 'admin' where id = %s returning id",
        world.a.family,
    )
    # an admin keeping the role can still be edited
    other = user(db, "admin")
    acting(db, world.admin, update, other)
    assert role_of(db, other) == "admin"


def test_a_disabled_account_reads_nothing(db: psycopg.Connection, world: SimpleNamespace) -> None:
    settle(db, world.a)
    mine = world.a
    before = {
        (mine.fisher, "boats"),
        (mine.fisher, "profiles"),
        (mine.family, "alerts"),
        (mine.family, "profiles"),
        (mine.searcher, "sightings"),
        (mine.searcher, "search_sorties"),
    }
    for who, table in before:
        assert seen(db, who, table, "1"), table
    for who in (mine.fisher, mine.family, mine.officer, mine.searcher):
        acting(db, world.admin, DISABLE, who, True)
        with signed_in(db, who):
            assert db.execute("select public.account_disabled()").fetchone() == (True,)
            tables = db.execute(
                "select tablename from pg_tables where schemaname = 'public' "
                "and tablename <> 'harbours' "
                "and has_table_privilege(format('public.%I', tablename), 'select')"
            ).fetchall()
            for (table,) in tables:
                assert db.execute(f"select count(*) from public.{table}").fetchone() == (0,), table


def test_every_table_and_the_photos_shut_out_disabled_accounts(db: psycopg.Connection) -> None:
    missing = db.execute(
        "select tablename from pg_tables t where schemaname = 'public' and tablename <> 'harbours' "
        "and not exists (select 1 from pg_policies p where p.schemaname = 'public' "
        "and p.tablename = t.tablename and p.policyname = 'active_only' "
        "and p.permissive = 'RESTRICTIVE')"
    ).fetchall()
    assert missing == []
    assert one(
        db,
        "select count(*) from pg_policies where schemaname = 'storage' "
        "and tablename = 'objects' and policyname = 'active_only' and permissive = 'RESTRICTIVE'",
    )


def test_a_disabled_person_writes_nothing(db: psycopg.Connection, world: SimpleNamespace) -> None:
    mine = world.a
    settle(db, mine)
    for who in (mine.fisher, mine.family, mine.searcher):
        acting(db, world.admin, DISABLE, who, True)
    refused(
        db,
        mine.searcher,
        InsufficientPrivilege,
        "select public.attach_photo(%s, %s)",
        mine.case,
        mine.report,
    )
    refused(
        db,
        mine.searcher,
        InsufficientPrivilege,
        "insert into storage.objects (bucket_id, name) values ('sightings', %s) returning id",
        f"{mine.case}/{mine.report}.jpg",
    )
    refused(
        db,
        mine.family,
        InsufficientPrivilege,
        "select public.report_problem(%s, 'no_contact', '')",
        mine.trip,
    )
    refused(
        db,
        mine.fisher,
        InsufficientPrivilege,
        "insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) "
        "values (%s, 'https://example.com/x', 'k', 'a') returning user_id",
        mine.fisher,
    )
    refused(
        db,
        mine.fisher,
        InsufficientPrivilege,
        "insert into public.boats (owner_id, harbour_id, reg_no) values (%s, %s, 'D-1') "
        "returning id",
        mine.fisher,
        mine.harbour,
    )
    for query in (
        "update public.boats set name = 'x' where id = %s",
        "update public.trips set status = 'cancelled' where boat_id = %s",
    ):
        assert changed(db, mine.fisher, query, mine.boat) == 0


ROLE = "select public.admin_update_profile(%s, 'Name', %s, null)"
MOVE = "select public.admin_save_boat(%s, %s, %s, %s, 'Fibre, outboard')"


@pytest.mark.parametrize("who", ["fisher", "family", "officer", "searcher"])
def test_no_role_change_while_in_an_open_case(
    db: psycopg.Connection, world: SimpleNamespace, who: str
) -> None:
    person = getattr(world.a, who)
    now = role_of(db, person)
    refused(db, world.admin, ObjectNotInPrerequisiteState, ROLE, person, "public")
    acting(db, world.admin, ROLE, person, now)  # other details may still be edited
    settle(db, world.a)
    acting(db, world.admin, ROLE, person, "public")
    assert role_of(db, person) == "public"


@pytest.mark.parametrize(
    ("trip", "case"), [("at_sea", "closed"), ("overdue", "closed"), ("returned", "open")]
)
def test_no_new_owner_while_the_boat_is_out_or_searched_for(
    db: psycopg.Connection, world: SimpleNamespace, trip: str, case: str
) -> None:
    mine = world.a
    other = user(db, "fisher")
    db.execute("update public.trips set status = %s where id = %s", (trip, mine.trip))
    db.execute("update public.cases set status = %s where trip_id = %s", (case, mine.trip))
    refused(
        db,
        world.admin,
        ObjectNotInPrerequisiteState,
        MOVE,
        mine.boat,
        "MOVE-1",
        other,
        mine.harbour,
    )
    acting(db, world.admin, MOVE, mine.boat, "MOVE-1", mine.fisher, mine.harbour)
    settle(db, mine)
    acting(db, world.admin, MOVE, mine.boat, "MOVE-1", other, mine.harbour)
    assert one(db, "select owner_id::text from public.boats where id = %s", mine.boat) == other
