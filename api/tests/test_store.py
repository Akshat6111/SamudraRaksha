"""Tests for the job queue and the evidence, run against both stores."""

import threading
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import pytest
from database import Scratch
from service.store import (
    LOCK_TIMEOUT,
    Evidence,
    EvidenceConflictError,
    MemoryStore,
    Sighting,
    Sortie,
    Store,
)

NOW = datetime(2026, 1, 1, tzinfo=UTC)
LATER = NOW + LOCK_TIMEOUT + timedelta(seconds=1)


@dataclass
class Backend:
    store: Store
    new_case: Callable[[], str]
    user: str


@pytest.fixture(params=["memory", "postgres"])
def backend(request: pytest.FixtureRequest) -> Iterator[Backend]:
    if request.param == "memory":
        made = iter(range(1000))
        yield Backend(MemoryStore(), lambda: f"c{next(made)}", "u1")
        return
    scratch = Scratch()
    try:
        yield Backend(scratch.store, scratch.case, scratch.user("controller"))
    finally:
        scratch.close()


def add(backend: Backend, case: str, sent: Evidence) -> set[str]:
    return backend.store.add_evidence(case, sent, backend.user, lambda in_force, new: None)


def test_a_case_has_only_one_job_waiting_or_running(backend: Backend) -> None:
    store, case = backend.store, backend.new_case()
    first = store.enqueue(case, 72)
    assert store.enqueue(case, 24) == first
    assert store.queue_length() == 1
    store.claim(NOW)
    assert store.enqueue(case, 24).id == first.id
    store.finish(first.id, 1)
    assert store.enqueue(case, 24).id != first.id
    assert store.latest_done(case).id == first.id


def test_a_stuck_job_is_retried_and_then_given_up(backend: Backend) -> None:
    store, case = backend.store, backend.new_case()
    job = store.enqueue(case, 1)
    assert store.claim(NOW).attempts == 1
    assert store.claim(NOW) is None
    now = LATER
    for attempt in (2, 3):
        assert store.claim(now).attempts == attempt
        now += LOCK_TIMEOUT + timedelta(seconds=1)
    assert store.claim(now) is None
    assert store.get_job(job.id).status == "failed"


def test_a_late_answer_from_an_old_attempt_is_ignored(backend: Backend) -> None:
    store, case = backend.store, backend.new_case()
    job = store.enqueue(case, 1)
    store.claim(NOW)
    store.claim(LATER)
    store.finish(job.id, 1)
    assert store.get_job(job.id).status == "running"
    store.finish(job.id, 2)
    assert store.latest_done(case).id == job.id


def test_a_failed_job_waits_again_only_with_retry(backend: Backend) -> None:
    store, case = backend.store, backend.new_case()
    job = store.enqueue(case, 1)
    store.claim(NOW)
    store.fail(job.id, 1, "boom", retry=True)
    assert (store.get_job(job.id).status, store.get_job(job.id).error) == ("queued", None)
    store.claim(NOW)
    store.fail(job.id, 2, "boom")
    assert (store.get_job(job.id).status, store.get_job(job.id).error) == ("failed", "boom")


def test_the_same_report_is_kept_once_and_an_id_cannot_be_reused(backend: Backend) -> None:
    case = backend.new_case()
    seen = Sighting("s1", 15.123456789012, 85.000000001, NOW, "debris")
    add(backend, case, Evidence(sightings=(seen,)))
    add(backend, case, Evidence(sightings=(seen, seen)))
    assert backend.store.evidence(case).sightings == (seen,)
    other = Sighting("s1", 16.0, 85.0, NOW, "debris")
    with pytest.raises(EvidenceConflictError):
        add(backend, case, Evidence(sightings=(other,)))
    assert backend.store.evidence(backend.new_case()) == Evidence()


def test_a_refused_report_is_not_saved(backend: Backend) -> None:
    case = backend.new_case()
    sortie = Sortie("a", ((10.0, 85.0), (10.1, 85.0), (10.1, 85.1)), 0.7, NOW)

    def refuse(in_force: Evidence, new: Evidence) -> None:
        raise RuntimeError("no")

    with pytest.raises(RuntimeError):
        backend.store.add_evidence(case, Evidence(sorties=(sortie,)), backend.user, refuse)
    assert backend.store.evidence(case) == Evidence()


def test_a_withdrawn_report_stays_out_even_when_it_is_sent_again(backend: Backend) -> None:
    store, case = backend.store, backend.new_case()
    sortie = Sortie("a", ((10.0, 85.0), (10.1, 85.0), (10.1, 85.1)), 0.7, NOW)
    sent = Evidence(sorties=(sortie,))
    assert add(backend, case, sent) == set()
    assert store.evidence(case) == sent
    assert not store.withdraw(case, "sighting", "a", backend.user, "wrong kind")
    assert store.withdraw(case, "sortie", "a", backend.user, "wrong area")
    assert store.withdraw(case, "sortie", "a", backend.user, "a second reason")
    assert store.evidence(case) == Evidence()
    assert add(backend, case, sent) == {"a"}
    assert store.evidence(case) == Evidence()


def test_two_threads_never_claim_the_same_job() -> None:
    store = MemoryStore()
    for i in range(200):
        store.enqueue(f"c{i}", 1)
    _claim_from_threads(store, threads=8, jobs=200)


def _claim_from_threads(store: Store, threads: int, jobs: int) -> None:
    taken: list[str] = []

    def work() -> None:
        while job := store.claim(NOW):
            taken.append(job.id)

    running = [threading.Thread(target=work) for _ in range(threads)]
    for thread in running:
        thread.start()
    for thread in running:
        thread.join()
    assert len(taken) == len(set(taken)) == jobs
