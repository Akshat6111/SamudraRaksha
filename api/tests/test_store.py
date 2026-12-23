"""Tests for the job queue and the evidence in the in-memory store."""

import threading
from datetime import UTC, datetime, timedelta

import pytest
from service.store import (
    LOCK_TIMEOUT,
    Evidence,
    EvidenceConflictError,
    MemoryStore,
    Sighting,
)

NOW = datetime(2026, 1, 1, tzinfo=UTC)
LATER = NOW + LOCK_TIMEOUT + timedelta(seconds=1)


def test_a_case_has_only_one_job_waiting_or_running() -> None:
    store = MemoryStore()
    first = store.enqueue("c1", 72)
    assert store.enqueue("c1", 24) == first
    store.claim(NOW)
    assert store.enqueue("c1", 24).id == first.id
    store.finish(first.id, 1)
    assert store.enqueue("c1", 24).id != first.id


def test_two_threads_never_claim_the_same_job() -> None:
    store = MemoryStore()
    for i in range(200):
        store.enqueue(f"c{i}", 1)
    taken: list[str] = []

    def work() -> None:
        while job := store.claim(NOW):
            taken.append(job.id)

    threads = [threading.Thread(target=work) for _ in range(8)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert len(taken) == len(set(taken)) == 200


def test_a_stuck_job_is_retried_and_then_given_up() -> None:
    store = MemoryStore()
    job = store.enqueue("c1", 1)
    assert store.claim(NOW).attempts == 1
    assert store.claim(NOW) is None
    now = LATER
    for attempt in (2, 3):
        assert store.claim(now).attempts == attempt
        now += LOCK_TIMEOUT + timedelta(seconds=1)
    assert store.claim(now) is None
    assert store.get_job(job.id).status == "failed"


def test_a_late_answer_from_an_old_attempt_is_ignored() -> None:
    store = MemoryStore()
    job = store.enqueue("c1", 1)
    store.claim(NOW)
    store.claim(LATER)
    store.finish(job.id, 1)
    assert store.get_job(job.id).status == "running"
    store.finish(job.id, 2)
    assert store.latest_done("c1").id == job.id


def test_the_same_report_is_kept_once_and_an_id_cannot_be_reused() -> None:
    store = MemoryStore()
    seen = Sighting("s1", 15.0, 85.0, NOW, "debris")
    store.add_evidence("c1", Evidence(sightings=(seen,)))
    store.add_evidence("c1", Evidence(sightings=(seen, seen)))
    assert store.evidence("c1").sightings == (seen,)
    other = Sighting("s1", 16.0, 85.0, NOW, "debris")
    with pytest.raises(EvidenceConflictError):
        store.add_evidence("c1", Evidence(sightings=(other,)))
    assert store.evidence("c2") == Evidence()
