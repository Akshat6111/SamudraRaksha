"""Which saved drift runs may be deleted. Every change is rolled back.

Run from the repo root:  api/.venv/Scripts/python -m pytest supabase/tests
"""

import uuid
from collections.abc import Iterator

import psycopg
import pytest
from local_env import require
from psycopg.errors import InsufficientPrivilege
from test_rls import POINT, signed_in, user


@pytest.fixture
def db() -> Iterator[psycopg.Connection]:
    try:
        (url,) = require("DATABASE_URL")
    except SystemExit:
        pytest.skip("DATABASE_URL is not set: the cleanup rules were NOT tested")
    conn = psycopg.connect(url)
    try:
        yield conn
    finally:
        conn.rollback()
        conn.close()


def case(db: psycopg.Connection) -> str:
    key = str(uuid.uuid4())
    db.execute(
        f"insert into public.cases (id, replay, lkp, lkp_time) values (%s, true, {POINT}, now())",
        (key,),
    )
    return key


def saved(
    db: psycopg.Connection, case_id: str | None, status: str, order: int = 0, days: int = 2
) -> str:
    """A result file ``days`` old, with a job of this status unless ``case_id`` is None."""
    job = str(uuid.uuid4())
    if case_id:
        db.execute(
            "insert into public.jobs (id, kind, case_id, hours, status, finished_order) "
            "values (%s, 'test-cleanup', %s, 24, %s, %s)",
            (job, case_id, status, order),
        )
    db.execute(
        "insert into storage.objects (bucket_id, name, created_at) "
        "values ('drift-results', %s, now() - make_interval(days => %s))",
        (f"{job}.npz", days),
    )
    return f"{job}.npz"


def stale(db: psycopg.Connection, keep: int = 3) -> set[str]:
    rows = db.execute("select public.stale_drift_results(%s)", (keep,)).fetchall()
    return {r[0] for r in rows}


def test_the_latest_three_runs_of_each_case_stay(db: psycopg.Connection) -> None:
    one, two = case(db), case(db)
    runs = [saved(db, one, "done", order) for order in (1, 2, 3, 4, 5)]
    only = saved(db, two, "done", 1, days=40)
    got = stale(db)
    assert set(runs[:2]) <= got
    assert not got & {*runs[2:], only}


def test_the_latest_run_stays_even_if_asked_to_keep_none(db: psycopg.Connection) -> None:
    one = case(db)
    older, latest = saved(db, one, "done", 1), saved(db, one, "done", 2)
    got = stale(db, keep=0)
    assert older in got and latest not in got


def test_waiting_and_young_files_stay_and_leftovers_go(db: psycopg.Connection) -> None:
    one, two = case(db), case(db)
    running, failed = saved(db, one, "running"), saved(db, two, "failed")
    orphan, young = saved(db, None, ""), saved(db, None, "", days=0)
    got = stale(db)
    assert {failed, orphan} <= got
    assert not got & {running, young}


def test_signed_in_users_cannot_call_it(db: psycopg.Connection) -> None:
    who = user(db, "controller")
    with signed_in(db, who), pytest.raises(InsufficientPrivilege):
        db.execute("select public.stale_drift_results()")
