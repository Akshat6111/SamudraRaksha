"""Data for the replay page: a few real test-split buoys run as missing boats.

Run from the repo root:  ml/.venv/Scripts/python design/final/scripts/build_replays.py
Cases are picked at fixed percentiles of the AI 48 h error, so bad forecasts are shown as well.
"""

import numpy as np
import pandas as pd
from build_data import ROOT, outlines, write_js
from check_forcing import glorys_cube, wind_cube
from sim.engine import run_drift
from sim.forcing import Forcing
from sim.geo import distance_km
from sim.probability import containment, prob_grid
from sim.track import Fix

OUT = ROOT / "design" / "final" / "data" / "replay-data.js"
DATA = ROOT / "ml" / "data"
HOUR = np.timedelta64(1, "h")
HOURS = 48
STEP_H = 3
PERCENTILES = (10, 30, 50, 70, 90, 99)


def pick_cases(errors: pd.DataFrame, cases: pd.DataFrame) -> list[tuple[int, str]]:
    """One demo-area case with a past track per percentile, each from a different buoy."""
    usable = errors[errors["in_demo_box"] & errors["has_past"]].dropna(subset=["with_track_48"])
    buoy_of = cases.set_index("case_id")["id"]
    picked: list[tuple[int, str]] = []
    used: set[str] = set()
    for percentile in PERCENTILES:
        target = usable["with_track_48"].quantile(percentile / 100)
        gap = (usable["with_track_48"] - target).abs()
        for case_id in usable.assign(gap=gap).sort_values(["gap", "case_id"])["case_id"]:
            buoy = str(buoy_of[case_id])
            if buoy not in used:
                picked.append((percentile, str(case_id)))
                used.add(buoy)
                break
    return picked


def replay(case: pd.Series, buoys: pd.DataFrame) -> dict:
    """Forecast one buoy from its last fix and record where it really went, every few hours."""
    mine = buoys[buoys["segment_id"] == case["segment_id"]].sort_values("time")
    past = mine[mine["time"].between(case["t0"] - pd.Timedelta(hours=24), case["t0"])]
    after = mine[mine["time"].between(case["t0"], case["t0"] + pd.Timedelta(hours=HOURS))]
    track = [Fix(np.datetime64(r.time, "ns"), r.lat, r.lon, True) for r in past.itertuples()]
    start = np.datetime64(case["t0"], "ns")
    span = start - 24 * HOUR, start + HOURS * HOUR
    forcing = Forcing(glorys_cube().window(*span), wind_cube().window(*span))
    result = run_drift(
        (case["lat0"], case["lon0"]), 0.5, start, HOURS, track=track, forcing=forcing
    )
    if result.mode != "ai":
        raise RuntimeError(result.reason)
    seconds = (after["time"] - case["t0"]).dt.total_seconds().to_numpy() / 3600
    frames = []
    for hour in range(STEP_H, HOURS + 1, STEP_H):
        i = hour * (len(result.lat) - 1) // HOURS
        grid = prob_grid(result.lat[i], result.lon[i])
        lat = float(np.interp(hour, seconds, after["lat"]))
        lon = float(np.interp(hour, seconds, after["lon"]))
        row = int(np.abs(grid.lats - lat).argmin())
        col = int(np.abs(grid.lons - lon).argmin())
        error = distance_km(result.lat[i].mean(), result.lon[i].mean(), lat, lon)
        frames.append(
            {
                "hour": hour,
                "ring50": outlines(grid, 50),
                "ring90": outlines(grid, 90),
                "truth": [round(lon, 4), round(lat, 4)],
                "errorKm": round(float(error), 1),
                "inside50": bool(containment(grid, 50)[row, col]),
                "inside90": bool(containment(grid, 90)[row, col]),
            }
        )
    return {
        "buoy": str(case["id"]),
        "startUtc": str(case["t0"]),
        "start": [round(float(case["lon0"]), 4), round(float(case["lat0"]), 4)],
        "past": [[round(r.lon, 4), round(r.lat, 4)] for r in past.iloc[::3].itertuples()],
        "frames": frames,
    }


def main() -> None:
    """Write data/replay-data.js."""
    cases = pd.read_parquet(DATA / "cases.parquet")
    errors = pd.read_parquet(DATA / "model_errors.parquet")
    buoys = pd.read_parquet(
        DATA / "buoys_clean.parquet", columns=["segment_id", "time", "lat", "lon"]
    )
    shown = []
    for percentile, case_id in pick_cases(errors, cases):
        case = cases[cases["case_id"] == case_id].iloc[0]
        one = {"percentile": percentile, **replay(case, buoys)}
        last = one["frames"][-1]
        print(
            f"p{percentile} {case_id}: {last['errorKm']} km, "
            f"in50 {last['inside50']}, in90 {last['inside90']}"
        )
        shown.append(one)
    write_js(OUT, "REPLAYS", shown)


if __name__ == "__main__":
    main()
