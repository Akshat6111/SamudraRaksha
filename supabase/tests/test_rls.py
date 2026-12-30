"""What each role can read and write. Everything is made inside one transaction and rolled back.

Run from the repo root:  api/.venv/Scripts/python -m pytest supabase/tests
"""

import json
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from types import SimpleNamespace

import psycopg
import pytest
from local_env import require
from psycopg.errors import InsufficientPrivilege

POINT = "extensions.st_setsrid(extensions.st_makepoint(85, 15), 4326)"


@pytest.fixture(scope="module")
def db() -> Iterator[psycopg.Connection]:
    try:
        (url,) = require("DATABASE_URL")
    except SystemExit:
        pytest.skip("DATABASE_URL is not set: row-level security was NOT tested")
    conn = psycopg.connect(url)
    try:
        yield conn
    finally:
        conn.rollback()
        conn.close()


def one(db: psycopg.Connection, query: str, *args: object) -> object:
    return db.execute(query, args).fetchone()[0]


def user(db: psycopg.Connection, role: str, harbour: str | None = None) -> str:
    key = str(uuid.uuid4())
    db.execute(
        "insert into auth.users (id, email) values (%s, %s)", (key, f"rls-{key}@example.com")
    )
    db.execute(
        "update public.profiles set role = %s, harbour_id = %s where id = %s", (role, harbour, key)
    )
    return key


def side(db: psycopg.Connection, label: str) -> SimpleNamespace:
    """One harbour with its boat, people, trip, case, search team and reports."""
    tag = f"{label}-{uuid.uuid4().hex[:8]}"
    got = SimpleNamespace()
    got.harbour = str(
        one(
            db,
            f"insert into public.harbours (name, state, geom) values (%s, 'Odisha', {POINT}) "
            "returning id",
            tag,
        )
    )
    got.fisher, got.family = user(db, "fisher"), user(db, "family")
    got.officer, got.searcher = user(db, "harbour_officer", got.harbour), user(db, "searcher")
    got.boat = str(
        one(
            db,
            "insert into public.boats (owner_id, harbour_id, reg_no) values (%s, %s, %s) "
            "returning id",
            got.fisher,
            got.harbour,
            tag,
        )
    )
    db.execute("insert into public.boat_family values (%s, %s)", (got.boat, got.family))
    got.trip = str(
        one(
            db,
            "insert into public.trips (boat_id, harbour_id, crew_count, depart_at, "
            "expected_return_at) values (%s, %s, 4, now() - interval '2 days', now()) "
            "returning id",
            got.boat,
            got.harbour,
        )
    )
    db.execute(
        f"insert into public.trip_fixes (trip_id, at, geom) values (%s, now(), {POINT})",
        (got.trip,),
    )
    got.case = str(
        one(
            db,
            f"insert into public.cases (trip_id, lkp, lkp_time) values (%s, {POINT}, now()) "
            "returning id",
            got.trip,
        )
    )
    got.team = str(one(db, "insert into public.teams (name) values (%s) returning id", tag))
    db.execute("insert into public.team_members values (%s, %s)", (got.team, got.searcher))
    db.execute(
        "insert into public.assignments (case_id, team_id) values (%s, %s)", (got.case, got.team)
    )
    db.execute(
        "insert into public.search_sorties (case_id, id, team_id, corners, pod, done_at, "
        "reported_by) values (%s, %s, %s, '[[15,85],[15,86],[16,86]]', 0.5, now(), %s)",
        (got.case, tag, got.team, got.searcher),
    )
    db.execute(
        "insert into public.sightings (case_id, id, team_id, geom, seen_at, kind, reported_by) "
        f"values (%s, %s, %s, {POINT}, now(), 'debris', %s)",
        (got.case, tag, got.team, got.searcher),
    )
    db.execute(
        "insert into public.alerts (user_id, case_id, kind) values (%s, %s, 'overdue')",
        (got.family, got.case),
    )
    got.report = tag
    return got


@pytest.fixture(scope="module")
def world(db: psycopg.Connection) -> SimpleNamespace:
    return SimpleNamespace(
        a=side(db, "a"),
        b=side(db, "b"),
        controller=user(db, "controller"),
        visitor=user(db, "public"),
    )


@contextmanager
def signed_in(db: psycopg.Connection, who: str | None) -> Iterator[None]:
    """Act as the website would for this user (or signed out), then undo everything."""
    db.execute("savepoint acting")
    try:
        if who is None:
            db.execute("set local role anon")
        else:
            db.execute("set local role authenticated")
            claims = json.dumps({"sub": who, "role": "authenticated"})
            db.execute("select set_config('request.jwt.claims', %s, true)", (claims,))
        yield
    finally:
        db.execute("rollback to savepoint acting")


def seen(db: psycopg.Connection, who: str, table: str, column: str) -> set[str]:
    with signed_in(db, who):
        return {str(r[0]) for r in db.execute(f"select {column} from public.{table}").fetchall()}


def changed(db: psycopg.Connection, who: str, query: str, *args: object) -> int:
    """Rows changed; 0 when policies hide them or the database refuses."""
    with signed_in(db, who):
        try:
            return db.execute(query, args).rowcount
        except InsufficientPrivilege:
            return 0


@pytest.mark.parametrize(
    ("table", "column", "own"),
    [
        ("boats", "id", "boat"),
        ("boat_family", "boat_id", "boat"),
        ("trips", "id", "trip"),
        ("trip_fixes", "trip_id", "trip"),
        ("cases", "id", "case"),
    ],
)
@pytest.mark.parametrize("role", ["family", "fisher"])
def test_family_and_fisher_see_only_their_own_boat(
    db: psycopg.Connection, world: SimpleNamespace, role: str, table: str, column: str, own: str
) -> None:
    for mine in (world.a, world.b):
        assert seen(db, getattr(mine, role), table, column) == {getattr(mine, own)}


@pytest.mark.parametrize("role", ["family", "fisher"])
def test_family_and_fisher_see_no_search_reports(
    db: psycopg.Connection, world: SimpleNamespace, role: str
) -> None:
    for table in ("search_sorties", "sightings", "assignments", "teams", "audit_log"):
        assert seen(db, getattr(world.a, role), table, "1") == set(), table


@pytest.mark.parametrize(
    ("table", "column", "own"),
    [
        ("search_sorties", "id", "report"),
        ("sightings", "id", "report"),
        ("assignments", "case_id", "case"),
        ("teams", "id", "team"),
        ("cases", "id", "case"),
        ("trips", "id", "trip"),
        ("boats", "id", "boat"),
    ],
)
def test_a_searcher_sees_only_what_their_team_is_assigned(
    db: psycopg.Connection, world: SimpleNamespace, table: str, column: str, own: str
) -> None:
    for mine in (world.a, world.b):
        assert seen(db, mine.searcher, table, column) == {getattr(mine, own)}


def test_a_cancelled_assignment_hides_the_case(
    db: psycopg.Connection, world: SimpleNamespace
) -> None:
    db.execute("savepoint cancel")
    db.execute(
        "update public.assignments set status = 'cancelled' where team_id = %s", (world.a.team,)
    )
    assert seen(db, world.a.searcher, "cases", "id") == set()
    db.execute("rollback to savepoint cancel")


def test_an_officer_sees_only_their_harbour(db: psycopg.Connection, world: SimpleNamespace) -> None:
    for table, column, own in (("boats", "id", "boat"), ("trips", "id", "trip")):
        assert seen(db, world.a.officer, table, column) == {getattr(world.a, own)}
    assert seen(db, world.a.officer, "cases", "id") == {world.a.case}
    set_status = "update public.trips set status = 'overdue' where id = %s"
    assert changed(db, world.a.officer, set_status, world.a.trip) == 1
    assert changed(db, world.a.officer, set_status, world.b.trip) == 0


def test_a_controller_sees_everything(db: psycopg.Connection, world: SimpleNamespace) -> None:
    for table, column, own in (
        ("boats", "id", "boat"),
        ("trips", "id", "trip"),
        ("cases", "id", "case"),
        ("search_sorties", "id", "report"),
        ("sightings", "id", "report"),
    ):
        got = seen(db, world.controller, table, column)
        assert {getattr(world.a, own), getattr(world.b, own)} <= got, table


def test_a_visitor_and_a_signed_out_browser_see_only_harbours(
    db: psycopg.Connection, world: SimpleNamespace
) -> None:
    for table in ("boats", "trips", "trip_fixes", "cases", "search_sorties", "sightings"):
        assert seen(db, world.visitor, table, "1") == set(), table
        with signed_in(db, None), pytest.raises(InsufficientPrivilege):
            db.execute(f"select 1 from public.{table}")
    with signed_in(db, None):
        assert one(db, "select count(*) from public.harbours") >= 2


def test_everyone_sees_only_their_own_profile_and_alerts(
    db: psycopg.Connection, world: SimpleNamespace
) -> None:
    assert seen(db, world.a.family, "profiles", "id") == {world.a.family}
    assert seen(db, world.a.family, "alerts", "user_id") == {world.a.family}
    assert seen(db, world.a.fisher, "alerts", "user_id") == set()


def test_nobody_can_change_their_role(db: psycopg.Connection, world: SimpleNamespace) -> None:
    people = [world.controller, world.visitor, world.a.fisher, world.a.family]
    for who in [*people, world.a.officer, world.a.searcher]:
        query = "update public.profiles set role = 'controller' where id = %s"
        assert changed(db, who, query, who) == 0


def test_a_sign_up_cannot_claim_a_role(db: psycopg.Connection) -> None:
    key = str(uuid.uuid4())
    db.execute(
        "insert into auth.users (id, email, raw_user_meta_data) values (%s, %s, %s)",
        (key, f"rls-{key}@example.com", json.dumps({"name": "x", "role": "controller"})),
    )
    assert one(db, "select role::text from public.profiles where id = %s", key) == "public"


def test_a_fisher_writes_only_for_their_own_boat(
    db: psycopg.Connection, world: SimpleNamespace
) -> None:
    fix = (
        "insert into public.trip_fixes (trip_id, at, geom) values "
        f"(%s, now() + interval '1 minute', {POINT})"
    )
    assert changed(db, world.a.fisher, fix, world.a.trip) == 1
    assert changed(db, world.a.fisher, fix, world.b.trip) == 0
    end = "update public.trips set status = 'returned' where id = %s"
    assert changed(db, world.a.fisher, end, world.a.trip) == 1
    assert changed(db, world.a.fisher, end, world.b.trip) == 0
    assert changed(db, world.a.family, end, world.a.trip) == 0
    boat = "insert into public.boats (owner_id, reg_no) values (%s, %s)"
    assert changed(db, world.a.fisher, boat, world.a.fisher, "RLS-NEW") == 1
    assert changed(db, world.a.fisher, boat, world.b.fisher, "RLS-FOR-OTHER") == 0
    assert changed(db, world.a.family, boat, world.a.family, "RLS-FAMILY") == 0


def test_reports_and_jobs_go_through_the_api_only(
    db: psycopg.Connection, world: SimpleNamespace
) -> None:
    sortie = (
        "insert into public.search_sorties (case_id, id, corners, pod, done_at, reported_by) "
        "values (%s, 'direct', '[[15,85],[15,86],[16,86]]', 1, now(), %s)"
    )
    for who in (world.controller, world.a.searcher):
        assert changed(db, who, sortie, world.a.case, who) == 0
        assert changed(db, who, "delete from public.search_sorties") == 0
        assert changed(db, who, "delete from public.jobs") == 0
    assert seen(db, world.a.searcher, "jobs", "1") == set()


def test_every_table_has_row_level_security(db: psycopg.Connection) -> None:
    open_tables = db.execute(
        "select relname from pg_class where relnamespace = 'public'::regnamespace "
        "and relkind in ('r', 'p') and not relrowsecurity"
    ).fetchall()
    assert open_tables == []


def test_an_admin_reads_people_and_boats_but_no_trips_or_cases(
    db: psycopg.Connection, world: SimpleNamespace
) -> None:
    admin = user(db, "admin")
    for table in ("trips", "trip_fixes", "cases", "search_sorties", "sightings", "alerts"):
        assert seen(db, admin, table, "1") == set(), table
    assert {admin, world.a.fisher} <= seen(db, admin, "profiles", "id")
    assert world.a.boat in seen(db, admin, "boats", "id")
