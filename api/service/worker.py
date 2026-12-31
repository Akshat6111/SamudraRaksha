"""One background thread that takes drift jobs and runs them, one at a time."""

import logging
import threading
import time
from collections.abc import Callable

from sim.engine import DriftResult, run_drift
from sim.forcing import Forcing
from sim.leeway import BOAT_TYPES

from service.results import Results
from service.store import Case, Job, Store

IDLE_S = 5.0  # an idle worker asks the database this often; a new request wakes it at once
RELOAD_S = 6 * 3600.0  # a new forcing file is made daily
RELOAD_RETRY_S = 600.0
EDGE_SHARE = 0.01  # say so when more than this share of particles met an edge rule
log = logging.getLogger(__name__)


class BadInputError(ValueError):
    """The job cannot run as asked; the message is safe to show."""


class Worker:
    """Claims jobs from the store and saves what ``run_drift`` returns."""

    def __init__(
        self,
        store: Store,
        results: Results,
        forcing: Forcing | None,
        reload: Callable[[], Forcing] | None = None,
    ) -> None:
        self.store = store
        self.results = results
        self.forcing = forcing
        self.reload = reload
        self._reload_at = 0.0  # on the monotonic clock; 0 loads before the first job
        self._stop = threading.Event()
        self._wake = threading.Event()
        self._thread: threading.Thread | None = None

    @property
    def alive(self) -> bool:
        return self._thread is not None and self._thread.is_alive()

    def start(self) -> None:
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, name="drift-worker", daemon=True)
        self._thread.start()

    def wake(self) -> None:
        """Look for a job now instead of at the next poll."""
        self._wake.set()

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()
        if self._thread:
            self._thread.join(timeout=30)

    def refresh(self, now: float | None = None) -> None:
        """Fetch the forcing again when it is due; a failure keeps what is loaded."""
        now = time.monotonic() if now is None else now
        if self.reload is None or now < self._reload_at:
            return
        try:
            self.forcing = self.reload()
        except Exception:
            log.exception("cannot load the forcing; keeping what is loaded")
            self._reload_at = now + RELOAD_RETRY_S
        else:
            self._reload_at = now + RELOAD_S

    def run_once(self) -> bool:
        """Run one waiting job; False if there was none."""
        job = self.store.claim()
        if job is None:
            return False
        began = time.monotonic()
        try:
            self.results.save(job.id, self._drift(job))
        except ValueError as error:  # bad input, such as forcing that does not reach the drift
            self.store.fail(job.id, job.attempts, str(error))
        except Exception:
            log.exception("drift job %s failed", job.id)
            self.store.fail(job.id, job.attempts, "the drift run failed", retry=True)
        else:
            self.store.finish(job.id, job.attempts)
            # also shows which server ran a job, when two share the queue
            log.info("drift job %s finished in %.1f s", job.id, time.monotonic() - began)
        return True

    def _loop(self) -> None:
        while not self._stop.is_set():
            self.refresh()
            try:
                busy = self.run_once()
            except Exception:  # the store itself failed; keep the thread alive and try again
                log.exception("the worker could not reach the job store")
                busy = False
            if not busy:
                self._wake.wait(IDLE_S)
                self._wake.clear()

    def _drift(self, job: Job) -> DriftResult:
        case = self.store.get_case(job.case_id)
        if case is None:
            raise BadInputError("the case no longer exists")
        if self.forcing is None:
            raise BadInputError("no current and wind data is loaded")
        self._check(case, self.forcing)
        result = run_drift(
            case.lkp,
            case.uncertainty_km,
            case.lkp_time,
            job.hours,
            case.boat_type,
            track=case.track or None,
            forcing=self.forcing,
            start_window_h=case.start_window_h,
        )
        last = case.track[-1] if case.track else None
        if last and not case.start_window_h and not last.drifting:
            result.warnings.append(
                "the last fix was taken under power; the boat probably moved on before drifting"
            )
        for share, what in (
            (result.left_box_share, "left the area covered by the current and wind data"),
            (result.land_share, "passed over land; beaching is not modelled"),
        ):
            if share > EDGE_SHARE:
                result.warnings.append(f"{share:.0%} of particles {what}")
        return result

    @staticmethod
    def _check(case: Case, forcing: Forcing) -> None:
        if case.boat_type not in BOAT_TYPES:
            raise BadInputError(f"unknown boat type {case.boat_type}")
        # outside the box the engine would silently reuse the edge values
        points = [case.lkp] if isinstance(case.lkp[0], float | int) else list(case.lkp)
        for cube in (forcing.current, forcing.wind):
            for lat, lon in points:
                inside_lat = cube.lats[0] <= lat <= cube.lats[-1]
                if not (inside_lat and cube.lons[0] <= lon <= cube.lons[-1]):
                    raise BadInputError("the start is outside the current and wind data")
