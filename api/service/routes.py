"""The endpoints. They are plain functions, so FastAPI runs them in its thread pool."""

from datetime import datetime

import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sim.engine import DriftResult
from sim.forcing import GridSampler
from sim.plan import Team, plan_search
from sim.probability import prob_grid

from service.auth import require_role
from service.evidence import hour_index, reweight
from service.geojson import probability_map
from service.schemas import DriftRequest, PlanRequest, UpdateRequest
from service.store import Evidence, EvidenceConflictError, Job, Sighting, Sortie, Store

router = APIRouter()
controller = Depends(require_role("controller"))
# Step 2.3 adds assignments; a searcher is then limited to the cases they are assigned to
field_report = Depends(require_role("controller", "searcher"))


@router.get("/health")
def health(request: Request) -> dict:
    worker = request.app.state.worker
    forcing = worker.forcing
    covered = forcing and {
        "current": _span(forcing.current),
        "wind": _span(forcing.wind),
    }
    return {
        "status": "ok",
        "forcing": covered,
        "worker_alive": worker.alive,
        "queue_length": worker.store.queue_length(),
    }


@router.post("/drift", status_code=202, dependencies=[controller])
def start_drift(body: DriftRequest, request: Request) -> dict:
    store: Store = request.app.state.store
    _require_case(store, body.case_id)
    job = store.enqueue(body.case_id, body.hours)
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
    run = request.app.state.results.load(job.id)
    return out | _map(run, store.evidence(job.case_id), _check_hour(run, hour))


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


@router.post("/search/update", dependencies=[field_report])
def search_update(body: UpdateRequest, request: Request) -> dict:
    store: Store = request.app.state.store
    job, run = _latest_run(request, body.case_id)
    hour = _check_hour(run, body.hour)
    sent = Evidence(
        tuple(Sortie(s.id, tuple(map(tuple, s.area)), s.pod, s.done_at) for s in body.sorties),
        tuple(Sighting(**s.model_dump()) for s in body.sightings),
    )
    # checked and saved together, so two requests cannot each pass on their own
    with request.app.state.evidence_lock:
        known = store.evidence(body.case_id)
        try:
            new = known.new_items(sent)
        except EvidenceConflictError as error:
            raise HTTPException(409, str(error)) from None
        skipped = reweight(run, known.plus(new)).skipped
        refused = {key: why for key, why in skipped.items() if key in new.ids()}
        if refused:
            detail = "; ".join(f"{key}: {why}" for key, why in refused.items())
            raise HTTPException(422, f"nothing was saved: {detail}")
        store.add_evidence(body.case_id, new)
    return {"job_id": job.id} | _map(run, store.evidence(body.case_id), hour)


def _require_case(store: Store, case_id: str) -> None:
    if store.get_case(case_id) is None:
        raise HTTPException(404, "no such case")


def _latest_run(request: Request, case_id: str) -> tuple[Job, DriftResult]:
    store: Store = request.app.state.store
    _require_case(store, case_id)
    job = store.latest_done(case_id)
    if job is None:
        raise HTTPException(409, "this case has no finished drift run yet")
    return job, request.app.state.results.load(job.id)


def _check_hour(run: DriftResult, hour: int | None) -> int:
    last = len(run.times) - 1
    if hour is None:
        return last
    if hour > last:
        raise HTTPException(422, f"this run ends at hour {last}")
    return hour


def _map(run: DriftResult, evidence: Evidence, hour: int) -> dict:
    update = reweight(run, evidence)
    grid = prob_grid(run.lat[hour], run.lon[hour], update.weights)
    return {
        "hour": hour,
        "at": _iso(run.times[hour]),
        "mode": run.mode,
        "reason": run.reason,
        "warnings": run.warnings + update.warnings,
    } | probability_map(grid)


def _iso(time: np.datetime64 | datetime) -> str:
    return f"{np.datetime64(time, 's')}Z"


def _span(cube: GridSampler) -> list[str]:
    return [_iso(t) for t in cube.times[[0, -1]].astype("datetime64[ns]")]
