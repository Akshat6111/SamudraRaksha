"""Tests for the worker: what it saves, and how failures are recorded."""

import logging
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import pytest
from service import worker as module
from service.results import Results
from service.store import Case, MemoryStore
from service.worker import Worker
from sim.forcing import Forcing
from uniform_cubes import uniform

T0 = datetime(2020, 1, 1, tzinfo=UTC)


def make(tmp_path: Path, forcing: Forcing | None, **case: object) -> tuple[Worker, MemoryStore]:
    store = MemoryStore()
    store.add_cases([Case(**{"id": "c1", "lkp": (10.0, 85.0), "lkp_time": T0} | case)])
    return Worker(store, Results(tmp_path), forcing), store


FORCING = Forcing(uniform(0.3, 0.0), uniform(4.0, 0.0))


def test_a_job_is_run_and_its_paths_saved(tmp_path: Path) -> None:
    worker, store = make(tmp_path, FORCING)
    job = store.enqueue("c1", 24)
    assert worker.run_once() and not worker.run_once()
    assert store.get_job(job.id).status == "done"
    got = worker.results.load(job.id)
    assert got.lat.shape == (25, 5000)
    assert got.times[0] == np.datetime64("2020-01-01T00", "ns")
    assert got.mode == "physics" and got.reason == "no track given"


def test_a_finished_job_is_logged(tmp_path: Path, caplog: pytest.LogCaptureFixture) -> None:
    worker, store = make(tmp_path, FORCING)
    job = store.enqueue("c1", 1)
    with caplog.at_level(logging.INFO, logger="service.worker"):
        worker.run_once()
    assert f"drift job {job.id} finished in" in caplog.text


@pytest.mark.parametrize(
    ("forcing", "case", "why"),
    [
        (None, {}, "no current and wind"),
        (FORCING, {"lkp_time": datetime(2021, 1, 1, tzinfo=UTC)}, "needs"),
        (FORCING, {"lkp": (30.0, 85.0)}, "outside"),
        (FORCING, {"boat_type": "RAFT"}, "boat type"),
    ],
)
def test_bad_input_fails_at_once_with_its_reason(
    tmp_path: Path, forcing: Forcing | None, case: dict, why: str
) -> None:
    worker, store = make(tmp_path, forcing, **case)
    job = store.enqueue("c1", 24)
    worker.run_once()
    done = store.get_job(job.id)
    assert (done.status, done.attempts) == ("failed", 1)
    assert why in done.error


def test_an_unexpected_error_is_retried_and_not_shown(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(*args: object, **kwargs: object) -> None:
        raise RuntimeError("secret detail")

    monkeypatch.setattr(module, "run_drift", broken)
    worker, store = make(tmp_path, FORCING)
    job = store.enqueue("c1", 24)
    while worker.run_once():
        pass
    done = store.get_job(job.id)
    assert (done.status, done.attempts, done.error) == ("failed", 3, "the drift run failed")


def test_the_thread_starts_and_stops(tmp_path: Path) -> None:
    worker, store = make(tmp_path, FORCING)
    job = store.enqueue("c1", 1)
    worker.start()
    for _ in range(200):
        if store.get_job(job.id).status == "done":
            break
        worker._stop.wait(0.05)
    assert worker.alive and store.get_job(job.id).status == "done"
    worker.stop()
    assert not worker.alive
