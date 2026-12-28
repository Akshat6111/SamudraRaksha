# ruff: noqa: F811  (pytest fixtures are imported, then named as arguments)
"""A family's problem report: the case it opens, who hears and who is refused. All rolled back.

Run from the repo root:  api/.venv/Scripts/python -m pytest supabase/tests
"""

from types import SimpleNamespace

import psycopg
import pytest
from psycopg.errors import InsufficientPrivilege, InvalidParameterValue, RaiseException
from test_overdue import alerts, check, connection, db, status, trip  # noqa: F401
from test_rls import one, signed_in, user

REPORT = "select public.report_problem(%s, %s, %s)"
NOT_DUE = -600


def report(
    db: psycopg.Connection, who: str, made: SimpleNamespace, reason: str, note: str = ""
) -> str:
    """Report as the website would, keeping the effects for the test to read."""
    with db.transaction():
        db.execute("set local role authenticated")
        db.execute(
            "select set_config('request.jwt.claims', json_build_object('sub', %s::text, "
            "'role', 'authenticated')::text, true)",
            (who,),
        )
        case = one(db, REPORT, made.id, reason, note)
        db.execute("reset role")
    return str(case)


def case_of(db: psycopg.Connection, made: SimpleNamespace) -> list[tuple]:
    return db.execute(
        "select id::text, opened_for, status, family_reported_at is not null "
        "from public.cases where trip_id = %s",
        (made.id,),
    ).fetchall()


def logged(db: psycopg.Connection, case: str) -> list[tuple]:
    return db.execute(
        "select actor::text, action, reason, at is not null from public.audit_log "
        "where case_id = %s order by id",
        (case,),
    ).fetchall()


def everyone(made: SimpleNamespace) -> set[str]:
    return {made.fisher, made.family, made.officer, made.controller}


def test_before_the_due_time_it_opens_a_family_concern(db: psycopg.Connection) -> None:
    made = trip(db, late_min=NOT_DUE)
    case = report(db, made.family, made, "called_for_help")
    assert status(db, made) == "at_sea"
    assert case_of(db, made) == [(case, "family_concern", "open", True)]
    assert sorted(alerts(db, made)) == sorted((who, "concern") for who in everyone(made))
    assert logged(db, case) == [(made.family, "family report", "called_for_help", True)]


def test_after_the_due_time_it_marks_the_boat_late_without_the_grace(
    db: psycopg.Connection,
) -> None:
    made = trip(db, late_min=5)  # inside the 30-minute grace
    case = report(db, made.family, made, "other", "  engine trouble on the last call  ")
    assert status(db, made) == "overdue"
    assert case_of(db, made) == [(case, "overdue", "open", True)]
    got = alerts(db, made)
    assert {who for who, kind in got if kind == "overdue"} == everyone(made)
    assert {who for who, kind in got if kind == "concern"} == {made.officer, made.controller}
    assert logged(db, case)[0][2] == "other: engine trouble on the last call"


def test_only_the_boats_family_may_report(db: psycopg.Connection) -> None:
    made, other = trip(db, late_min=NOT_DUE), trip(db, late_min=NOT_DUE)
    for who in (other.family, made.fisher, made.officer, made.controller, user(db, "public")):
        with pytest.raises(InsufficientPrivilege), signed_in(db, who):
            db.execute(REPORT, (made.id, "no_contact", ""))
    with pytest.raises(InsufficientPrivilege), signed_in(db, None):
        db.execute(REPORT, (made.id, "no_contact", ""))
    assert case_of(db, made) == []


@pytest.mark.parametrize("state", ["planned", "returned", "cancelled"])
def test_a_boat_that_is_not_at_sea_cannot_be_reported(db: psycopg.Connection, state: str) -> None:
    made = trip(db, status=state)
    with pytest.raises(RaiseException), signed_in(db, made.family):
        db.execute(REPORT, (made.id, "no_contact", ""))


@pytest.mark.parametrize(
    ("reason", "note"), [("bored", ""), (None, ""), ("other", "   "), ("no_contact", "x" * 201)]
)
def test_a_report_needs_a_known_reason_and_a_short_note(
    db: psycopg.Connection, reason: str | None, note: str
) -> None:
    made = trip(db, late_min=NOT_DUE)
    with pytest.raises(InvalidParameterValue), signed_in(db, made.family):
        db.execute(REPORT, (made.id, reason, note))


def test_reporting_again_adds_no_case_and_tells_only_a_new_reason(
    db: psycopg.Connection,
) -> None:
    made = trip(db, late_min=NOT_DUE)
    case = report(db, made.family, made, "no_contact")
    assert report(db, made.family, made, "no_contact") == case
    assert len(alerts(db, made)) == 4
    report(db, made.family, made, "called_for_help")
    newer = alerts(db, made)[4:]
    assert sorted(newer) == sorted([(made.officer, "concern"), (made.controller, "concern")])
    assert len(case_of(db, made)) == 1
    assert len(logged(db, case)) == 3


def test_a_return_reaches_everyone_told_of_the_concern(db: psycopg.Connection) -> None:
    made = trip(db, late_min=NOT_DUE)
    report(db, made.family, made, "bad_weather")
    db.execute("update public.trips set status = 'returned' where id = %s", (made.id,))
    assert {who for who, kind in alerts(db, made) if kind == "returned"} == everyone(made)
    assert case_of(db, made)[0][2] == "open"


def test_a_concern_that_becomes_late_keeps_its_case_and_widens_the_start(
    db: psycopg.Connection,
) -> None:
    made = trip(db, late_min=NOT_DUE, fix_min=None)
    case = report(db, made.family, made, "no_contact")
    # as if the report had been made 20 hours ago and the due time has since passed
    db.execute("alter table public.cases disable trigger check_start_window")
    db.execute(
        "update public.cases set drift_start_latest = now() - interval '20 hours' where id = %s",
        (case,),
    )
    db.execute("alter table public.cases enable trigger check_start_window")
    db.execute(
        "update public.trips set expected_return_at = now() - interval '1 hour' where id = %s",
        (made.id,),
    )
    check(db)
    assert case_of(db, made) == [(case, "family_concern", "open", True)]
    assert {who for who, kind in alerts(db, made) if kind == "overdue"} == everyone(made)
    assert one(
        db,
        "select drift_start_latest = now() - interval '1 hour' from public.cases where id = %s",
        case,
    )
