"""Result numbers from docs/EVALUATION.md and one test-split buoy replayed, for the landing page.

Used by build_tide.py. Nothing is typed by hand: bar values come from docs/EVALUATION.md and the
replay is a NOAA buoy from the test split, chosen by a fixed rule.
"""

import re

import numpy as np
import pandas as pd
from build_data import LEVELS, ROOT, outlines
from check_forcing import glorys_cube, wind_cube
from sim.engine import run_drift
from sim.forcing import Forcing
from sim.geo import distance_km
from sim.probability import containment, prob_grid
from sim.track import Fix

EVALUATION = ROOT / "docs" / "EVALUATION.md"
DATA = ROOT / "ml" / "data"
HOUR = np.timedelta64(1, "h")
REPLAY_H = 48
REPLAY_PAD_DEG = 0.5
BARS = (
    ("circle", "1. Circle (stays at start)"),
    ("physics", "3b. Current + windage by drogue state"),
    ("persistence", "4. Persistence"),
    ("ai", "AI, with track"),
)


def bar_areas(text: str) -> dict[str, int]:
    """Median 48 h areas, km², of the four methods on the test cases that have a past track."""
    models = text[text.index("<!-- models:start -->") : text.index("<!-- models:end -->")]
    start = models.index("### All test cases, cases with a 24 h past track")
    table = models[start : models.index("**All test cases", start)]
    areas = {}
    for key, method in BARS:
        row = re.search(rf"^\| {re.escape(method)} \| 48 h \|[^|]*\| ([\d,]+) ", table, re.M)
        if row is None:
            raise ValueError(f"no 48 h row for {method}")
        areas[key] = int(row.group(1).replace(",", ""))
    return areas


def pick_replay(errors: pd.DataFrame) -> str:
    """The demo-box case with a past track whose AI 48 h error is closest to their median.

    A fixed rule, so the page shows a typical case and not a flattering one.
    """
    usable = errors[errors["in_demo_box"] & errors["has_past"]].dropna(subset=["with_track_48"])
    gap = (usable["with_track_48"] - usable["with_track_48"].median()).abs()
    order = usable.assign(gap=gap).sort_values(["gap", "case_id"])
    return str(order["case_id"].iloc[0])


def replay() -> dict:
    """Run the chosen test buoy as if it were a missing boat, then compare with where it went."""
    case_id = pick_replay(pd.read_parquet(DATA / "model_errors.parquet"))
    cases = pd.read_parquet(DATA / "cases.parquet")
    case = cases[cases["case_id"] == case_id].iloc[0]
    buoys = pd.read_parquet(
        DATA / "buoys_clean.parquet", columns=["segment_id", "time", "lat", "lon"]
    )
    mine = buoys[buoys["segment_id"] == case["segment_id"]]
    past = mine[mine["time"].between(case["t0"] - pd.Timedelta(hours=24), case["t0"])]
    after = mine[mine["time"].between(case["t0"], case["t0"] + pd.Timedelta(hours=REPLAY_H))]
    track = [Fix(np.datetime64(r.time, "ns"), r.lat, r.lon, True) for r in past.itertuples()]
    start = np.datetime64(case["t0"], "ns")
    span = start - 24 * HOUR, start + REPLAY_H * HOUR
    forcing = Forcing(glorys_cube().window(*span), wind_cube().window(*span))
    result = run_drift(
        (case["lat0"], case["lon0"]), 0.5, start, REPLAY_H, track=track, forcing=forcing
    )
    if result.mode != "ai":
        raise RuntimeError(result.reason)
    grid = prob_grid(result.lat[-1], result.lon[-1])
    true_lat, true_lon = float(case["lat48"]), float(case["lon48"])
    row = int(np.abs(grid.lats - true_lat).argmin())
    col = int(np.abs(grid.lons - true_lon).argmin())
    levels = {str(p): outlines(grid, p) for p in LEVELS}
    truth = [[round(r.lon, 4), round(r.lat, 4)] for r in after.iloc[::3].itertuples()]
    truth.append([round(true_lon, 4), round(true_lat, 4)])
    shown = np.vstack(levels["90"] + [truth])
    west, south = shown.min(axis=0) - REPLAY_PAD_DEG
    east, north = shown.max(axis=0) + REPLAY_PAD_DEG
    box = (float(west), float(south), float(east), float(north))
    return {
        "caseId": case_id,
        "buoy": str(case["id"]),
        "startUtc": str(case["t0"]),
        "start": [round(float(case["lon0"]), 4), round(float(case["lat0"]), 4)],
        "past": [[round(r.lon, 4), round(r.lat, 4)] for r in past.iloc[::3].itertuples()],
        "truth": truth,
        "levels": levels,
        "errorKm": round(
            float(distance_km(result.lat[-1].mean(), result.lon[-1].mean(), true_lat, true_lon)), 1
        ),
        "inside90": bool(containment(grid, 90)[row, col]),
        "box": [round(v, 3) for v in box],
    }
