# ruff: noqa: F811  (pytest fixtures are imported, then named as arguments)
"""The admin's rules. The migration may not be applied to the project yet, so these tests apply it
inside their own transaction and roll everything back.

Run from the repo root:  api/.venv/Scripts/python -m pytest supabase/tests/test_admin.py
"""

from collections.abc import Iterator
from types import SimpleNamespace

import psycopg
import pytest
from local_env import ROOT, require
from psycopg.errors import CheckViolation, InsufficientPrivilege, InvalidParameterValue
from test_control import acting
from test_rls import one, seen, side, signed_in, user

MIGRATION = ROOT / "supabase" / "migrations" / "20261230000200_admin_manage.sql"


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
        applied = one(
            conn,
            "select count(*) from information_schema.columns where table_schema = 'public' "
            "and table_name = 'profiles' and column_name = 'disabled_role'",
        )
        if not applied:
            conn.execute(MIGRATION.read_text(encoding="utf-8"))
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
