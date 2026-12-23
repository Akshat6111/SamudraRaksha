"""What only the real database can prove: row locks, restarts, tracks and the audit log."""

from collections.abc import Iterator
from datetime import timedelta

import psycopg
import pytest
from database import T0, Scratch
from service.postgres_store import PostgresStore
from service.store import Evidence, Sighting
from test_store import NOW, _claim_from_threads


@pytest.fixture
def scratch() -> Iterator[Scratch]:
    made = Scratch()
    try:
        yield made
    finally:
        made.close()


def test_workers_on_separate_connections_never_share_a_job(scratch: Scratch) -> None:
    for _ in range(20):
        scratch.store.enqueue(scratch.case(), 1)
    _claim_from_threads(scratch.store, threads=4, jobs=20)


def test_a_job_another_worker_has_locked_is_skipped_not_waited_for(scratch: Scratch) -> None:
    first = scratch.store.enqueue(scratch.case(), 1)
    second = scratch.store.enqueue(scratch.case(), 1)
    with psycopg.connect(scratch.url) as other:
        other.execute("select 1 from public.jobs where id = %s for update", (first.id,))
        assert scratch.store.claim(NOW).id == second.id
        assert scratch.store.claim(NOW) is None


def test_a_queued_job_survives_a_restart(scratch: Scratch) -> None:
    job = scratch.store.enqueue(scratch.case(), 5)
    restarted = PostgresStore(scratch.url, job_kind=scratch.kind)
    try:
        assert restarted.claim(NOW).id == job.id
    finally:
        restarted.close()


def test_every_fix_up_to_the_last_known_time_becomes_the_track(scratch: Scratch) -> None:
    owner = scratch.user("fisher")
    boat = scratch.sql(
        "insert into public.boats (owner_id, reg_no) values (%s, %s) returning id::text",
        owner,
        f"TEST-{scratch.kind}",
    )[0][0]
    scratch.boats.append(boat)
    trip = scratch.sql(
        "insert into public.trips (boat_id, harbour_id, crew_count, depart_at, "
        "expected_return_at, status) select %s, id, 4, %s, %s, 'returned' "
        "from public.harbours limit 1 returning id::text",
        boat,
        T0 - timedelta(days=2),
        T0,
    )[0][0]
    for hours, drifting in ((-25, False), (-24, True), (0, True), (1, True)):
        scratch.sql(
            "insert into public.trip_fixes (trip_id, at, geom, drifting) values "
            "(%s, %s, extensions.st_setsrid(extensions.st_makepoint(85.5, 10.25), 4326), %s)",
            trip,
            T0 + timedelta(hours=hours),
            drifting,
        )
    case = scratch.case()
    scratch.sql("update public.cases set trip_id = %s where id = %s", trip, case)
    got = scratch.store.get_case(case)
    assert got.lkp == (10.0, 85.0) and got.lkp_time == T0
    assert [f.drifting for f in got.track] == [False, True, True]  # the later fix is left out
    assert (got.track[-1].lat, got.track[-1].lon) == (10.25, 85.5)


def test_a_planned_area_comes_back_as_its_corners(scratch: Scratch) -> None:
    case = scratch.case()
    scratch.sql(
        "update public.cases set lkp = extensions.st_geomfromtext("
        "'POLYGON((85 10, 86 10, 86 11, 85 10))', 4326) where id = %s",
        case,
    )
    assert scratch.store.get_case(case).lkp == ((10.0, 85.0), (10.0, 86.0), (11.0, 86.0))


def test_unknown_and_badly_formed_ids_are_not_found(scratch: Scratch) -> None:
    store = scratch.store
    for key in ("no", "00000000-0000-0000-0000-000000000000"):
        assert store.role_of(key) is None
        assert store.get_case(key) is None
        assert store.get_job(key) is None
        assert store.latest_done(key) is None


def test_a_withdrawal_is_logged_once_and_the_log_cannot_be_edited(scratch: Scratch) -> None:
    case, user = scratch.case(), scratch.user("controller")
    seen = Sighting("d1", 10.0, 85.0, NOW, "debris")
    scratch.store.add_evidence(case, Evidence(sightings=(seen,)), user, lambda *_: None)
    scratch.store.withdraw(case, "sighting", "d1", user, "a fishing float")
    scratch.store.withdraw(case, "sighting", "d1", user, "again")
    log = scratch.sql(
        "select actor::text, action, item_id, reason from public.audit_log where case_id = %s", case
    )
    assert log == [(user, "withdraw sighting", "d1", "a fishing float")]
    for change in (
        "update public.audit_log set reason = 'x' where case_id = %s",
        "delete from public.audit_log where case_id = %s",
        "update public.sightings set withdrawn_at = null, withdrawn_by = null, "
        "withdraw_reason = null where case_id = %s",
    ):
        with pytest.raises(psycopg.errors.RaiseException):
            scratch.sql(change, case)
