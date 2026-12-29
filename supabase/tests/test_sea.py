"""Who can read and write the sea forecasts. Every change is rolled back.

Before the migration is applied, it is run inside the test's own transaction, so it is tested
without changing the database.

Run from the repo root:  api/.venv/Scripts/python -m pytest supabase/tests
"""

from collections.abc import Iterator

import psycopg
import pytest
from local_env import ROOT, require
from psycopg.errors import CheckViolation, InsufficientPrivilege
from test_rls import POINT, signed_in, user

MIGRATION = ROOT / "supabase" / "migrations" / "20261230000100_sea_forecasts.sql"
INSERT = (
    "insert into public.sea_forecasts "
    "(harbour_id, made_at, starts_at, wave_m, wind_kmh, gust_kmh) "
    "values (%s, now(), now(), %s::real[], %s::real[], %s::real[])"
)
HOURS = [1.0] * 72


@pytest.fixture(scope="module")
def db() -> Iterator[psycopg.Connection]:
    try:
        (url,) = require("DATABASE_URL")
    except SystemExit:
        pytest.skip("DATABASE_URL is not set: the sea forecast rules were NOT tested")
    conn = psycopg.connect(url)
    try:
        conn.execute("set local lock_timeout = '5s'")
        if conn.execute("select to_regclass('public.sea_forecasts')").fetchone()[0] is None:
            conn.execute(MIGRATION.read_text(encoding="utf-8"))
        yield conn
    finally:
        conn.rollback()
        conn.close()


@pytest.fixture(scope="module")
def harbour(db: psycopg.Connection) -> str:
    key = db.execute(
        "insert into public.harbours (name, state, geom) "
        f"values ('sea-test', 'Odisha', {POINT}) returning id"
    ).fetchone()[0]
    db.execute(INSERT, (key, HOURS, HOURS, HOURS))
    return str(key)


@pytest.mark.parametrize("role", ["fisher", "family", "controller", "public"])
def test_anyone_signed_in_reads_the_forecast(
    db: psycopg.Connection, harbour: str, role: str
) -> None:
    who = user(db, role)
    with signed_in(db, who):
        got = db.execute(
            "select wave_m from public.sea_forecasts where harbour_id = %s", (harbour,)
        ).fetchone()
    assert got == (HOURS,)


def test_a_visitor_who_is_not_signed_in_reads_nothing(db: psycopg.Connection, harbour: str) -> None:
    with signed_in(db, None), pytest.raises(InsufficientPrivilege):
        db.execute("select 1 from public.sea_forecasts")


@pytest.mark.parametrize(
    "query",
    [
        "update public.sea_forecasts set wave_m = wave_m where harbour_id = %s",
        "delete from public.sea_forecasts where harbour_id = %s",
    ],
)
def test_nobody_signed_in_can_change_it(db: psycopg.Connection, harbour: str, query: str) -> None:
    for role in ("fisher", "controller", "admin"):
        who = user(db, role)
        with signed_in(db, who), pytest.raises(InsufficientPrivilege):
            db.execute(query, (harbour,))


def test_nobody_signed_in_can_add_a_row(db: psycopg.Connection, harbour: str) -> None:
    who = user(db, "controller")
    with signed_in(db, who), pytest.raises(InsufficientPrivilege):
        db.execute(INSERT, (harbour, HOURS, HOURS, HOURS))


def test_the_job_can_replace_a_row(db: psycopg.Connection, harbour: str) -> None:
    with db.transaction(force_rollback=True):
        db.execute("set local role service_role")
        changed = db.execute(
            "update public.sea_forecasts set wave_m = wave_m where harbour_id = %s", (harbour,)
        ).rowcount
    assert changed == 1


@pytest.mark.parametrize(
    "wave",
    [HOURS[:-1], [1.0] * 12, [*HOURS[:-1], None]],
    ids=["uneven", "short", "hole"],
)
def test_an_incomplete_forecast_is_refused(
    db: psycopg.Connection, harbour: str, wave: list
) -> None:
    with pytest.raises(CheckViolation), db.transaction():
        db.execute(
            "update public.sea_forecasts set wave_m = %s::real[] where harbour_id = %s",
            (wave, harbour),
        )
