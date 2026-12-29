"""Replay a buoy as a missing boat: drift it as the evaluation did, then see where it went.

The movement is exactly Step 1.6's: the frozen with-track correction, its fitted noise, and the
buoy's own wind push (not a boat's leeway), from the buoy's exact last position. The areas are the
product's: the most probable cells of the particle cloud.
"""

from collections.abc import Sequence

import numpy as np
import pandas as pd
from case_drift import Factory
from forcing import Cube, windows
from sim.drift import advect
from sim.geo import distance_km
from sim.noise import noise, with_noise
from sim.probability import Grid, area_km2, containment, prob_grid

PERCENTILES = (10, 30, 50, 70, 90, 99)
LEVELS = (50, 90)

# hour -> (latitudes, longitudes), each (cases, particles)
Clouds = dict[int, tuple[np.ndarray, np.ndarray]]


def pick_pages(errors: pd.DataFrame, cases: pd.DataFrame) -> list[tuple[int, str]]:
    """One demo-box case with a past track per error percentile, each from a different buoy.

    A fixed rule on the 48 h error, so bad forecasts are shown as well as good ones.
    """
    usable = errors[errors["in_demo_box"] & errors["has_past"]].dropna(subset=["with_track_48"])
    buoy_of = cases.set_index("case_id")["id"]
    picked: list[tuple[int, str]] = []
    used: set[str] = set()
    for percentile in PERCENTILES:
        gap = (usable["with_track_48"] - usable["with_track_48"].quantile(percentile / 100)).abs()
        for case_id in usable.assign(gap=gap).sort_values(["gap", "case_id"])["case_id"]:
            buoy = str(buoy_of[case_id])
            if buoy not in used:
                picked.append((percentile, str(case_id)))
                used.add(buoy)
                break
    return picked


def drift_clouds(
    cubes: tuple[Cube, Cube, Cube],
    cases: pd.DataFrame,
    windage: dict,
    factory: Factory | None,
    model_noise: tuple[float, float],
    particles: int,
    hours: Sequence[int],
    seed: int = 0,
) -> Clouds:
    """Each case's particles at each of ``hours``; ``model_noise`` is (sigma m/s, memory h)."""
    current, wind, deep = cubes
    rng = np.random.default_rng(seed)
    cloud = cases.loc[cases.index.repeat(particles)]
    start, end = cases["t0"].min(), cases["t0"].max() + pd.Timedelta(hours=max(hours))
    base = None if factory is None else factory(cloud, deep.window(start, end))
    errors = noise(len(cloud), max(hours), *model_noise, rng)
    got = advect(
        *windows(current, wind, start, end),
        cloud["lat0"].to_numpy(),
        cloud["lon0"].to_numpy(),
        cloud["t0"].to_numpy(),
        np.where(cloud["drogued"], windage["drogued"], windage["undrogued"]),
        hours=tuple(hours),
        correction=with_noise(base, cloud["t0"].to_numpy(), errors),
    )
    shape = len(cases), particles
    return {h: (lat.reshape(shape), lon.reshape(shape)) for h, (lat, lon) in got.positions.items()}


def judge(grid: Grid, lat: float, lon: float) -> dict[str, float | bool]:
    """Whether the true position is inside the 50% and 90% areas, and their sizes."""
    row = int(np.abs(grid.lats - lat).argmin())
    col = int(np.abs(grid.lons - lon).argmin())
    # a point off the grid lands on its empty padding cells, so it counts as outside
    out: dict[str, float | bool] = {}
    for level in LEVELS:
        mask = containment(grid, level)
        out[f"inside{level}"] = bool(mask[row, col])
        out[f"area{level}"] = area_km2(grid, mask)
    return out


def score_cloud(lat: np.ndarray, lon: np.ndarray, truth: tuple[float, float]) -> dict:
    """One case at one hour against ``truth`` (lat, lon), with the centre's error in km."""
    out = judge(prob_grid(lat, lon), *truth)
    out["error_km"] = float(distance_km(lat.mean(), lon.mean(), *truth))
    return out


def truth_at(track: pd.DataFrame, t0: pd.Timestamp, hour: int) -> tuple[float, float]:
    """Where the buoy really was ``hour`` hours after ``t0``; ``track`` is sorted by time."""
    seconds = (track["time"] - t0).dt.total_seconds().to_numpy() / 3600
    if not seconds.min() <= hour <= seconds.max():
        raise ValueError(f"the track does not reach {hour} h")
    return (
        float(np.interp(hour, seconds, track["lat"])),
        float(np.interp(hour, seconds, track["lon"])),
    )


def passes(share: float, interval: tuple[float, float], expected: float) -> bool:
    """The Step 3.6 rule for one lead time, fixed before the run.

    Most true positions are inside the 90% area, and the 95% interval holds the share that
    docs/EVALUATION.md reports for the same kind of case.
    """
    return share > 0.5 and interval[0] <= expected <= interval[1]
