"""Step 2.1: what do the engine's two speed shortcuts change on validation cases?

Run from the repo root:
    python ml/07_engine_check.py                    # gridded AI against per-particle AI
    python ml/07_engine_check.py --particles 2000   # fewer particles against 5,000
Real validation buoys stand in for boats: their past day is passed to the engine as drifting
fixes, and both runs use the same random numbers. The test split is never loaded.
Pass rules, fixed before the first run, all medians over cases at 48 h:
    grid: the cloud's centre moves < 1 km and the 90% area changes < 2%
    particles: the 90% area changes < 5%
"""

import argparse
import json
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from pathlib import Path

import numpy as np
import pandas as pd
from check_forcing import glorys_cube, wind_cube
from sim.engine import DEFAULT_PARTICLES, load_config, run_drift
from sim.forcing import Forcing
from sim.geo import distance_km
from sim.probability import area_km2, containment, prob_grid
from sim.track import Fix

ML = Path(__file__).parent
DATA = ML / "data"
HOUR = np.timedelta64(1, "h")
HOURS = 48
CASES = 48
PER_BUOY = 4
MAX_CENTRE_KM = 1.0
MAX_GRID_AREA_CHANGE = 0.02
MAX_PARTICLE_AREA_CHANGE = 0.05


def pick(cases: pd.DataFrame, n: int) -> pd.DataFrame:
    """A fixed sample of validation cases with a past day, at most ``PER_BUOY`` per buoy."""
    usable = cases[(cases["split"] == "validation") & cases["has_past"]]
    mixed = usable.sample(frac=1, random_state=0)
    return mixed.groupby("id").head(PER_BUOY).head(n).reset_index(drop=True)


def tracks_of(cases: pd.DataFrame) -> list[list[Fix]]:
    """Each case's hourly positions of the 24 h up to its start."""
    buoys = pd.read_parquet(
        DATA / "buoys_clean.parquet", columns=["segment_id", "time", "lat", "lon"]
    )
    out = []
    for case in cases.itertuples():
        mine = buoys[buoys["segment_id"] == case.segment_id]
        mine = mine[mine["time"].between(case.t0 - pd.Timedelta(hours=24), case.t0)]
        out.append(
            [Fix(np.datetime64(r.time, "ns"), r.lat, r.lon, True) for r in mine.itertuples()]
        )
    return out


def summary(got) -> tuple[float, float, float]:  # noqa: ANN001  (engine.DriftResult)
    """Centre of the cloud and 90% area at the last hour."""
    lat, lon = got.lat[-1].astype(float), got.lon[-1].astype(float)
    grid = prob_grid(lat, lon)
    return lat.mean(), lon.mean(), area_km2(grid, containment(grid, 90))


def one_case(job: tuple) -> dict:
    """Run a case twice, the reference way and the faster way."""
    lat0, lon0, t0, track, particles = job
    start = np.datetime64(t0, "ns")
    span = start - 24 * HOUR, start + HOURS * HOUR
    forcing = Forcing(glorys_cube().window(*span), wind_cube().window(*span))
    config = load_config()
    if particles is None:
        runs = [(replace(config, ai_grid_deg=None), DEFAULT_PARTICLES), (config, DEFAULT_PARTICLES)]
    else:
        runs = [(config, DEFAULT_PARTICLES), (config, particles)]
    results = []
    for settings, n in runs:
        got = run_drift(
            (lat0, lon0), 0.5, start, HOURS, n=n, track=track, forcing=forcing, config=settings
        )
        if got.mode != "ai":
            raise RuntimeError(got.reason)
        results.append(summary(got))
    (lat_a, lon_a, area_a), (lat_b, lon_b, area_b) = results
    return {
        "centre_km": float(distance_km(lat_a, lon_a, lat_b, lon_b)),
        "area_reference_km2": area_a,
        "area_km2": area_b,
        "area_change": abs(area_b / area_a - 1),
    }


def main() -> None:
    """Run the chosen comparison, print and save the medians."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--particles", type=int)
    parser.add_argument("--cases", type=int, default=CASES)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    cases = pick(pd.read_parquet(DATA / "cases.parquet"), args.cases)
    jobs = [
        (c.lat0, c.lon0, c.t0, track, args.particles)
        for c, track in zip(cases.itertuples(), tracks_of(cases), strict=True)
    ]
    with ProcessPoolExecutor(args.workers) as pool:
        rows = pd.DataFrame(pool.map(one_case, jobs))
    out = {
        "cases": len(rows),
        "buoys": int(cases["id"].nunique()),
        "hours": HOURS,
        "median_centre_km": float(rows["centre_km"].median()),
        "max_centre_km": float(rows["centre_km"].max()),
        "median_area_change": float(rows["area_change"].median()),
        "max_area_change": float(rows["area_change"].max()),
        "median_area_reference_km2": float(rows["area_reference_km2"].median()),
        "median_area_km2": float(rows["area_km2"].median()),
    }
    if args.particles is None:
        out["passed"] = (
            out["median_centre_km"] < MAX_CENTRE_KM
            and out["median_area_change"] < MAX_GRID_AREA_CHANGE
        )
        name = "engine_check_grid"
    else:
        out["particles"] = args.particles
        out["passed"] = out["median_area_change"] < MAX_PARTICLE_AREA_CHANGE
        name = f"engine_check_{args.particles}"
    (DATA / f"{name}.json").write_text(json.dumps(out, indent=2))
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
