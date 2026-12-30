"""The endpoints. They are plain functions, so FastAPI runs them in its thread pool."""

import math
from datetime import UTC, datetime, timedelta

import httpx
import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sim.engine import EVALUATED_H, MAX_H, DriftResult
from sim.forcing import GridSampler
from sim.plan import Team, plan_search
from sim.probability import area_km2, containment, prob_grid

from service.auth import User, require_role
from service.evidence import Reweighted, hour_index, reweight
from service.geojson import probability_map, rings
from service.schemas import DriftRequest, PlanRequest, UpdateRequest, WithdrawRequest
from service.store import (
    Case,
    Evidence,
    EvidenceConflictError,
    Job,
    Sighting,
    Sortie,
    Store,
)

router = APIRouter()
LONG_RUN_STEP_H = 6  # a longer run is spread wide: hourly frames would be tens of MB
controller = Depends(require_role("controller"))
# a searcher is limited to the cases their team is assigned to
field_report = Depends(require_role("controller", "searcher"))


@router.get("/live")
def live() -> dict:
    """For the host's health check. No database, so a database fault cannot restart the server."""
    return {"status": "ok"}


@router.get("/health")
def health(request: Request) -> dict:
    worker = request.app.state.worker
    forcing = worker.forcing
    covered = forcing and {
        "current": _span(forcing.current),
        "wind": _span(forcing.wind),
    }
    if covered and forcing.made_at is not None:
        covered["made_at"] = _iso(forcing.made_at)
    return {
        "status": "ok",
        "forcing": covered,
        "worker_alive": worker.alive,
        "queue_length": worker.store.queue_length(),
    }


@router.post("/drift", status_code=202)
def start_drift(body: DriftRequest, request: Request, user: User = controller) -> dict:
    store: Store = request.app.state.store
    case = store.get_case(body.case_id)
    if case is None:
        raise HTTPException(404, "no such case")
    hours = body.hours or _default_hours(case)
    wait = request.app.state.limiter.take(user)
    if wait is not None:
        raise HTTPException(
            429,
            f"too many drift runs; try again in {math.ceil(wait / 60)} min",
            headers={"Retry-After": str(wait)},
        )
    job = store.enqueue(body.case_id, hours)
    request.app.state.worker.wake()
    return {"job_id": job.id, "status": job.status, "hours": job.hours}


@router.get("/drift/{job_id}", dependencies=[controller])
def get_drift(job_id: str, request: Request, hour: int | None = Query(None, ge=0)) -> dict:
    store: Store = request.app.state.store
    job = store.get_job(job_id)
    if job is None:
        raise HTTPException(404, "no such job")
    out = {"job_id": job.id, "case_id": job.case_id, "status": job.status, "hours": job.hours}
    if job.status != "done":
        return out | {"error": job.error}
    run = _load(request, job.id)
    update = reweight(run, store.evidence(job.case_id))
    return out | _map(run, update, _check_hour(run, hour))


@router.get("/drift/{job_id}/frames", dependencies=[controller])
def get_frames(job_id: str, request: Request, hour: int | None = Query(None, ge=0)) -> dict:
    """The 50% and 90% areas through the whole run, with all reports applied.

    With ``hour``, only that frame: a quick refresh of what is on screen after a report.
    """
    store: Store = request.app.state.store
    job = store.get_job(job_id)
    if job is None:
        raise HTTPException(404, "no such job")
    if job.status != "done":
        raise HTTPException(409, "this drift run is not finished")
    run = _load(request, job.id)
    update = reweight(run, store.evidence(job.case_id))
    last = len(run.times) - 1
    if hour is None:
        step = 1 if last <= EVALUATED_H else LONG_RUN_STEP_H
        hours = sorted({*range(0, last + 1, step), last})
    else:
        hours = [_check_hour(run, hour)]
    return {
        "job_id": job.id,
        "case_id": job.case_id,
        "hours": last,
        "mode": run.mode,
        "reason": run.reason,
        "warnings": run.warnings + update.warnings,
        "frames": [_frame(run, update.weights, h) for h in hours],
    }


@router.post("/search/plan", dependencies=[controller])
def search_plan(body: PlanRequest, request: Request) -> dict:
    store: Store = request.app.state.store
    job, run = _latest_run(request, body.case_id)
    h = hour_index(run, body.at)
    if h is None:
        raise HTTPException(422, "that time is outside the latest drift run")
    update = reweight(run, store.evidence(body.case_id))
    grid = prob_grid(run.lat[h], run.lon[h], update.weights)
    plan = plan_search(grid, [Team(**team.model_dump()) for team in body.teams])
    assignments = [
        {
            "team": a.team,
            "area": a.polygon,  # (lat, lon) corners, as /search/update takes them
            "pod": a.pod,
            "success": a.success,
        }
        for a in plan.assignments
    ]
    return {
        "job_id": job.id,
        "at": _iso(run.times[h]),
        "assignments": assignments,
        "success": plan.success,
        "warnings": run.warnings + update.warnings,
    }


@router.post("/search/update")
def search_update(body: UpdateRequest, request: Request, user: User = field_report) -> dict:
    store: Store = request.app.state.store
    if user.role == "searcher" and not store.is_assigned(user.id, body.case_id):
        raise HTTPException(403, "your team is not assigned to this case")
    job, run = _latest_run(request, body.case_id)
    hour = _check_hour(run, body.hour)
    sent = Evidence(
        tuple(Sortie(s.id, tuple(map(tuple, s.area)), s.pod, s.done_at) for s in body.sorties),
        tuple(Sighting(**s.model_dump()) for s in body.sightings),
    )

    checked: list[Reweighted] = []

    def usable(in_force: Evidence, new: Evidence) -> None:
        checked.append(reweight(run, in_force.plus(new)))
        skipped = checked[-1].skipped
        refused = {key: why for key, why in skipped.items() if key in new.ids()}
        if refused:
            detail = "; ".join(f"{key}: {why}" for key, why in refused.items())
            raise HTTPException(422, f"nothing was saved: {detail}")

    try:
        gone = store.add_evidence(body.case_id, sent, user.id, usable)
    except EvidenceConflictError as error:
        raise HTTPException(409, str(error)) from None
    notes = [f"report {key} was withdrawn earlier and stays out" for key in sorted(gone)]
    out = {"job_id": job.id, "withdrawn": sorted(gone)}
    if not body.map:
        return out | {"warnings": run.warnings + checked[-1].warnings + notes}
    # the check already weighed exactly what is now in force, so it is not read or computed again
    out |= _map(run, checked[-1], hour)
    out["warnings"] += notes
    return out


@router.post("/search/withdraw")
def search_withdraw(body: WithdrawRequest, request: Request, user: User = controller) -> dict:
    """Take a wrong report out of the map; it stays in the database and the audit log."""
    store: Store = request.app.state.store
    job, run = _latest_run(request, body.case_id)
    hour = _check_hour(run, body.hour)
    if not store.withdraw(body.case_id, body.kind, body.id, user.id, body.reason):
        raise HTTPException(404, "no such report")
    return {"job_id": job.id} | _map(run, reweight(run, store.evidence(body.case_id)), hour)


def _default_hours(case: Case) -> int:
    """The evaluated 72 h, or for a live case that is older, enough to reach the present."""
    if not case.live:
        return EVALUATED_H
    needed = math.ceil((datetime.now(UTC) - case.lkp_time) / timedelta(hours=1))
    if needed > MAX_H:
        raise HTTPException(
            422,
            f"reaching the present needs {needed} h and the limit is {MAX_H} h; "
            "narrow the start window or ask for fewer hours",
        )
    return max(EVALUATED_H, needed)


def _require_case(store: Store, case_id: str) -> None:
    if store.get_case(case_id) is None:
        raise HTTPException(404, "no such case")


def _latest_run(request: Request, case_id: str) -> tuple[Job, DriftResult]:
    store: Store = request.app.state.store
    _require_case(store, case_id)
    job = store.latest_done(case_id)
    if job is None:
        raise HTTPException(409, "this case has no finished drift run yet")
    return job, _load(request, job.id)


def _load(request: Request, job_id: str) -> DriftResult:
    try:
        return request.app.state.results.load(job_id)
    except FileNotFoundError:
        raise HTTPException(410, "this drift run was deleted; run the drift again") from None
    except (OSError, httpx.HTTPError):
        raise HTTPException(503, "cannot read the saved drift run; try again") from None


def _check_hour(run: DriftResult, hour: int | None) -> int:
    last = len(run.times) - 1
    if hour is None:
        return last
    if hour > last:
        raise HTTPException(422, f"this run ends at hour {last}")
    return hour


def _map(run: DriftResult, update: Reweighted, hour: int) -> dict:
    grid = prob_grid(run.lat[hour], run.lon[hour], update.weights)
    return {
        "hour": hour,
        "at": _iso(run.times[hour]),
        "mode": run.mode,
        "reason": run.reason,
        "warnings": run.warnings + update.warnings,
    } | probability_map(grid)


def _frame(run: DriftResult, weights: np.ndarray, hour: int) -> dict:
    grid = prob_grid(run.lat[hour], run.lon[hour], weights)
    out = {
        "hour": hour,
        "at": _iso(run.times[hour]),
        "centre": [
            round(float(np.average(run.lon[hour], weights=weights)), 5),
            round(float(np.average(run.lat[hour], weights=weights)), 5),
        ],
    }
    for percent in (50, 90):
        mask = containment(grid, percent)
        out[f"rings{percent}"] = rings(grid, mask)
        out[f"area{percent}_km2"] = area_km2(grid, mask)
    return out


def _iso(time: np.datetime64 | datetime) -> str:
    return f"{np.datetime64(time, 's')}Z"


def _span(cube: GridSampler) -> list[str]:
    return [_iso(t) for t in cube.times[[0, -1]].astype("datetime64[ns]")]
