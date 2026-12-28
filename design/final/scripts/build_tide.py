"""The demo case, result numbers and coastline the final design draws.

Run from the repo root:  ml/.venv/Scripts/python design/final/scripts/build_tide.py
The boat is made up. Its 24 h drifting track is one particle of our own engine, picked by a fixed
rule: the one that ends nearest the last position chosen for the story. The engine then forecasts
from that track with the AI, and nothing about the forecast is adjusted. Result numbers are read
from docs/EVALUATION.md and the buoy files.
"""

from datetime import timedelta, timezone

import numpy as np
import pandas as pd
from build_data import ROOT, TEAMS, harbours, land, outlines, write_js
from check_forcing import glorys_cube, wind_cube
from evaluation_replay import EVALUATION, bar_areas, replay
from matplotlib.path import Path as Outline
from sim.engine import run_drift
from sim.forcing import HistoricalForcing
from sim.geo import distance_km
from sim.plan import Plan, plan_search
from sim.probability import area_km2, containment, prob_grid
from sim.search import apply_search
from sim.track import Fix

OUT = ROOT / "design" / "final" / "data" / "landing-data.js"
HOUR = np.timedelta64(1, "h")
ENGINE_FAILED_AT = (17.51, 83.18)  # off Visakhapatnam
STORY_FIX = (16.84, 82.51)  # where the story loses the signal, off the Godavari delta
LAST_FIX_UTC = np.datetime64("2024-11-12T12:00", "ns")  # 17:30 in India
FIX_UNCERTAINTY_KM = 1.0
TRACK_H = 24
FORECAST_H = 72
SEARCH_H = 24
MAX_OFFSHORE_KM = 20.0  # further out a phone has no signal
SAMPLE = 700  # particles kept for drawing
SAMPLE_STEP_H = 3
HOME = "Kakinada"


def first_contact(lat: np.ndarray, lon: np.ndarray, rings: list) -> np.ndarray:
    """For each particle, the first hour it is on land, or -1. Inputs are (hours, particles)."""
    points = np.column_stack([lon.ravel(), lat.ravel()])
    on_land = np.zeros(len(points), dtype=bool)
    for ring in rings:
        on_land |= Outline(ring).contains_points(points)
    on_land = on_land.reshape(lat.shape)
    return np.where(on_land.any(axis=0), on_land.argmax(axis=0), -1)


def nearest_particle(lat: np.ndarray, lon: np.ndarray, target: tuple[float, float]) -> int:
    """The particle that ends nearest ``target`` (lat, lon)."""
    return int(np.argmin(distance_km(lat, lon, *target)))


def shore_km(lat: float, lon: float, rings: list) -> float:
    """Distance from a point to the nearest coastline vertex."""
    points = np.vstack([np.asarray(ring) for ring in rings])
    return float(distance_km(points[:, 1], points[:, 0], lat, lon).min())


def demo_track(forcing: HistoricalForcing) -> list[Fix]:
    """Hourly fixes of one simulated boat drifting with its engine dead."""
    start = LAST_FIX_UTC - TRACK_H * HOUR
    past = run_drift(ENGINE_FAILED_AT, 0.1, start, TRACK_H, forcing=forcing)
    i = nearest_particle(past.lat[-1], past.lon[-1], STORY_FIX)
    return [
        Fix(start + h * HOUR, float(past.lat[h, i]), float(past.lon[h, i]), True)
        for h in range(TRACK_H + 1)
    ]


def areas(lat: np.ndarray, lon: np.ndarray, weights: np.ndarray | None = None) -> dict:
    """Outlines and areas of the 50% and 90% regions."""
    grid = prob_grid(lat, lon, weights)
    return {
        "area50": round(area_km2(grid, containment(grid, 50))),
        "area90": round(area_km2(grid, containment(grid, 90))),
        "ring50": outlines(grid, 50),
        "ring90": outlines(grid, 90),
    }


def plan_data(plan: Plan) -> dict:
    """A search plan as the page needs it."""
    speeds = {team.name: team for team in TEAMS}
    return {
        "success": round(plan.success, 4),
        "teams": [
            {
                "letter": "ABC"[[t.name for t in TEAMS].index(a.team)],
                "name": a.team,
                "hours": speeds[a.team].hours,
                "south": round(a.south, 4),
                "west": round(a.west, 4),
                "north": round(a.north, 4),
                "east": round(a.east, 4),
                "pod": round(a.pod, 4),
                "success": round(a.success, 4),
            }
            for a in plan.assignments
        ],
    }


def demo_case(rings: list) -> dict:
    """The late boat: its track, hourly forecast and search plan before and after one report."""
    forcing = HistoricalForcing(glorys_cube(), wind_cube())
    track = demo_track(forcing)
    fix = (track[-1].lat, track[-1].lon)
    offshore = shore_km(*fix, rings)
    run = run_drift(fix, FIX_UNCERTAINTY_KM, LAST_FIX_UTC, FORECAST_H, track=track, forcing=forcing)
    if run.mode != "ai":
        raise RuntimeError(f"the demo run is not in AI mode: {run.reason}")
    if offshore > MAX_OFFSHORE_KM:
        raise RuntimeError(f"last fix is {offshore:.0f} km offshore; a phone would have no signal")

    every = np.linspace(0, run.lat.shape[1] - 1, SAMPLE).astype(int)
    contact = first_contact(run.lat[:, every], run.lon[:, every], rings)
    sampled = []
    for hour in range(0, FORECAST_H + 1, SAMPLE_STEP_H):
        lat, lon = run.lat[hour, every].copy(), run.lon[hour, every].copy()
        stopped = (contact >= 0) & (contact <= hour)  # drawn where they first touched land
        lat[stopped] = run.lat[contact[stopped], every[stopped]]
        lon[stopped] = run.lon[contact[stopped], every[stopped]]
        sampled.append(np.round(np.column_stack([lon, lat]).astype(float), 3).tolist())

    frames = [{"hour": h, **areas(run.lat[h], run.lon[h])} for h in range(FORECAST_H + 1)]
    lat, lon = run.lat[SEARCH_H], run.lon[SEARCH_H]
    plan = plan_search(prob_grid(lat, lon, run.weights), TEAMS)
    first = plan.assignments[0]
    box = [
        (first.south, first.west),
        (first.south, first.east),
        (first.north, first.east),
        (first.north, first.west),
    ]
    weights = apply_search(lat, lon, run.weights, box, first.pod)
    home = next(h for h in harbours() if h["name"] == HOME)
    india = timezone(timedelta(hours=5, minutes=30))
    local = pd.Timestamp(LAST_FIX_UTC).tz_localize("UTC").tz_convert(india)
    return {
        "mode": run.mode,
        "reason": run.reason,
        "fix": [round(fix[1], 4), round(fix[0], 4)],
        "fixLocal": local.strftime("%H:%M, %d %b").replace(" 0", " "),
        "offshoreKm": round(offshore),
        "homeKm": round(float(distance_km(*fix, home["lat"], home["lon"]))),
        "particles": int(run.lat.shape[1]),
        "landShare": round(run.land_share, 4),
        "track": [[round(f.lon, 4), round(f.lat, 4)] for f in track],
        "frames": frames,
        "sampleStepH": SAMPLE_STEP_H,
        "samples": sampled,
        "searchHour": SEARCH_H,
        "before": {**areas(lat, lon), "plan": plan_data(plan)},
        "after": {
            **areas(lat, lon, weights),
            "plan": plan_data(plan_search(prob_grid(lat, lon, weights), TEAMS)),
        },
    }


def main() -> None:
    """Write data/landing-data.js."""
    rings = land()
    bars = bar_areas(EVALUATION.read_text(encoding="utf-8"))
    buoys = pd.read_parquet(ROOT / "ml" / "data" / "buoys_bob.parquet", columns=["id", "time"])
    data = {
        "areas48": bars,
        "smallerThanPhysics": round(100 * (1 - bars["ai"] / bars["physics"])),
        "buoys": int(buoys["id"].nunique()),
        "years": int(buoys["time"].dt.year.nunique()),
        "case": demo_case(rings),
        "replay": replay(),
        "land": rings,
        "harbours": harbours(),
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    write_js(OUT, "TIDE", data)
    case = data["case"]
    print(f"bars {bars}; {data['buoys']} buoys, {data['years']} years")
    print(
        f"fix {case['fix']} {case['offshoreKm']} km offshore, {case['homeKm']} km from {HOME}; "
        f"{case['mode']}, land share {case['landShare']:.1%}"
    )
    for hour in (24, 48, 72):
        frame = case["frames"][hour]
        print(f"  {hour} h: 50% {frame['area50']} km2, 90% {frame['area90']} km2")
    before, after = case["before"]["plan"]["success"], case["after"]["plan"]["success"]
    print(f"plan {before:.1%} -> after A {after:.1%}")


if __name__ == "__main__":
    main()
