"""Where cases, jobs and search evidence are kept.

``Store`` is what the service needs. ``MemoryStore`` keeps everything in the process, so it is
lost on restart; Step 2.3 adds the Postgres version, which claims jobs with
``FOR UPDATE SKIP LOCKED``.
"""

import threading
import uuid
from collections.abc import Sequence
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from typing import Protocol

from sim.leeway import FISHING
from sim.track import Fix

LOCK_TIMEOUT = timedelta(minutes=10)
MAX_ATTEMPTS = 3
ACTIVE = ("queued", "running")


@dataclass(frozen=True)
class Case:
    """One missing boat."""

    id: str
    lkp: tuple[float, float] | tuple[tuple[float, float], ...]  # last fix, or the fishing area
    lkp_time: datetime
    uncertainty_km: float = 1.0
    boat_type: str = FISHING
    track: tuple[Fix, ...] = ()


@dataclass(frozen=True)
class Job:
    """One drift run, from request to result."""

    id: str
    case_id: str
    hours: int
    status: str = "queued"  # queued, running, done or failed
    attempts: int = 0
    locked_at: datetime | None = None
    finished_order: int = 0
    error: str | None = None


@dataclass(frozen=True)
class Sortie:
    """An area that was searched without finding anything."""

    id: str
    area: tuple[tuple[float, float], ...]
    pod: float
    done_at: datetime


@dataclass(frozen=True)
class Sighting:
    """Debris or the boat, reported at a point."""

    id: str
    lat: float
    lon: float
    seen_at: datetime
    kind: str


@dataclass(frozen=True)
class Evidence:
    """Everything learned about one case since it opened."""

    sorties: tuple[Sortie, ...] = ()
    sightings: tuple[Sighting, ...] = ()

    def new_items(self, more: "Evidence") -> "Evidence":
        """The items of ``more`` not stored yet; raises if an id is reused with other content."""
        fresh = []
        for old, new in ((self.sorties, more.sorties), (self.sightings, more.sightings)):
            known = {item.id: item for item in old}
            added = []
            for item in new:
                if item.id not in known:
                    known[item.id] = item
                    added.append(item)
                elif known[item.id] != item:
                    raise EvidenceConflictError(f"id {item.id} was already used for another report")
            fresh.append(tuple(added))
        return Evidence(*fresh)

    def plus(self, more: "Evidence") -> "Evidence":
        """Both sets of items."""
        return Evidence(self.sorties + more.sorties, self.sightings + more.sightings)

    def ids(self) -> set[str]:
        return {item.id for item in (*self.sorties, *self.sightings)}


class EvidenceConflictError(ValueError):
    """Two different reports carry the same id."""


class Store(Protocol):
    """What the service asks of its database."""

    def role_of(self, user_id: str) -> str | None: ...
    def get_case(self, case_id: str) -> Case | None: ...
    def enqueue(self, case_id: str, hours: int) -> Job: ...
    def get_job(self, job_id: str) -> Job | None: ...
    def claim(self, now: datetime | None = None) -> Job | None: ...
    def finish(self, job_id: str, attempt: int) -> None: ...
    def fail(self, job_id: str, attempt: int, error: str, retry: bool = False) -> None: ...
    def latest_done(self, case_id: str) -> Job | None: ...
    def queue_length(self) -> int: ...
    def evidence(self, case_id: str) -> Evidence: ...
    def add_evidence(self, case_id: str, more: Evidence) -> None: ...


@dataclass
class MemoryStore:
    """A ``Store`` in memory, safe to share between the web threads and the worker."""

    roles: dict[str, str] = field(default_factory=dict)
    cases: dict[str, Case] = field(default_factory=dict)
    _jobs: dict[str, Job] = field(default_factory=dict)
    _evidence: dict[str, Evidence] = field(default_factory=dict)
    _finished: int = 0
    _lock: threading.RLock = field(default_factory=threading.RLock)

    def role_of(self, user_id: str) -> str | None:
        return self.roles.get(user_id)

    def get_case(self, case_id: str) -> Case | None:
        return self.cases.get(case_id)

    def enqueue(self, case_id: str, hours: int) -> Job:
        """A new job, or the case's job that is already waiting or running."""
        with self._lock:
            for job in self._jobs.values():
                if job.case_id == case_id and job.status in ACTIVE:
                    return job
            job = Job(str(uuid.uuid4()), case_id, hours)
            self._jobs[job.id] = job
            return job

    def get_job(self, job_id: str) -> Job | None:
        return self._jobs.get(job_id)

    def claim(self, now: datetime | None = None) -> Job | None:
        """Take the oldest waiting job, or one whose worker has been silent too long."""
        now = now or datetime.now(UTC)
        with self._lock:
            for job in list(self._jobs.values()):
                stuck = job.status == "running" and now - job.locked_at > LOCK_TIMEOUT
                if stuck and job.attempts >= MAX_ATTEMPTS:
                    self._jobs[job.id] = replace(
                        job, status="failed", error="the run did not finish"
                    )
                elif stuck or job.status == "queued":
                    taken = replace(job, status="running", attempts=job.attempts + 1, locked_at=now)
                    self._jobs[job.id] = taken
                    return taken
            return None

    def finish(self, job_id: str, attempt: int) -> None:
        """Mark a job done, unless another attempt has taken it over since."""
        with self._lock:
            job = self._jobs[job_id]
            if job.status == "running" and job.attempts == attempt:
                self._finished += 1
                self._jobs[job_id] = replace(job, status="done", finished_order=self._finished)

    def fail(self, job_id: str, attempt: int, error: str, retry: bool = False) -> None:
        """Record a failure; with ``retry`` the job waits again while attempts remain."""
        with self._lock:
            job = self._jobs[job_id]
            if job.status != "running" or job.attempts != attempt:
                return
            if retry and attempt < MAX_ATTEMPTS:
                self._jobs[job_id] = replace(job, status="queued")
            else:
                self._jobs[job_id] = replace(job, status="failed", error=error)

    def latest_done(self, case_id: str) -> Job | None:
        with self._lock:
            done = [j for j in self._jobs.values() if j.case_id == case_id and j.status == "done"]
        return max(done, key=lambda j: j.finished_order, default=None)

    def queue_length(self) -> int:
        with self._lock:
            return sum(job.status == "queued" for job in self._jobs.values())

    def evidence(self, case_id: str) -> Evidence:
        return self._evidence.get(case_id, Evidence())

    def add_evidence(self, case_id: str, more: Evidence) -> None:
        """Keep the new items; sending the same report again changes nothing."""
        with self._lock:
            known = self.evidence(case_id)
            self._evidence[case_id] = known.plus(known.new_items(more))

    def add_cases(self, cases: Sequence[Case]) -> None:
        """Seed cases, for tests and local runs."""
        self.cases.update({case.id: case for case in cases})
