"""Training and validation data for the correction models. Test buoys never get in."""

from pathlib import Path

import numpy as np
import pandas as pd
from check_forcing import at
from forcing import Cube, months, windows
from forcing_tiles import glorys_15m_tiles, stokes_tiles
from geography import Shore
from sim.drift import PAST_H, advect
from sim.features import velocity_between

DATA = Path(__file__).parent / "data"
FIT_SPLITS = ("train", "validation")
LEAD_STEP_H = 3  # with-track rows are taken this often along each case
LEAD_MAX_H = 72
MAX_GAP_H = 3.0
SAMPLED = ("cur_u", "cur_v", "wind_u", "wind_v", "deep_u", "deep_v")


def deep_cube() -> Cube:
    """GLORYS currents near 15 m."""
    paths = [DATA / "forcing" / "currents_15m" / f"{t.name}.nc" for t in glorys_15m_tiles()]
    return Cube(paths, ("uo", "vo"), step_h=24, offset_h=12)


def stokes_cube() -> Cube:
    """WAVERYS Stokes drift."""
    paths = [DATA / "forcing" / "stokes" / f"{t.name}.nc" for t in stokes_tiles()]
    return Cube(paths, ("VSDX", "VSDY"), step_h=3)


def add_extras(samples: pd.DataFrame, stokes: Cube, shore: Shore) -> pd.DataFrame:
    """Add Stokes drift, distance to coast and depth at every row."""
    parts = []
    for part in months(samples, "time"):
        near = stokes.window(part["time"].min(), part["time"].max())
        values = np.hstack([at(near, part), shore.sample(part["lat"], part["lon"])])
        names = ("stokes_u", "stokes_v", "coast_km", "depth_m")
        parts.append(part.assign(**dict(zip(names, values.T.astype(np.float32), strict=True))))
    return pd.concat(parts).sort_index()


def smoothed(rows: pd.DataFrame, values: np.ndarray, hours: int) -> np.ndarray:
    """``values`` (n, 2) averaged over ``hours`` around each row, within one track and split."""
    out = np.empty_like(values)
    time = rows["time"].to_numpy()
    for index in rows.groupby(["segment_id", "split"], sort=False).indices.values():
        index = index[np.argsort(time[index])]
        series = pd.DataFrame(values[index], index=pd.DatetimeIndex(time[index]))
        window = series.rolling(f"{hours}h", center=True, closed="both", min_periods=1)
        out[index] = window.mean().to_numpy()
    return out


def fit_cases(cases: pd.DataFrame) -> pd.DataFrame:
    """Train and validation cases only."""
    return cases[cases["split"].isin(FIT_SPLITS)].reset_index(drop=True)


def split_buoys(cases: pd.DataFrame) -> dict[str, set[int]]:
    """Which buoys belong to each split."""
    return {name: set(part["id"]) for name, part in cases.groupby("split")}


def fit_rows(tracks: pd.DataFrame, cases: pd.DataFrame) -> pd.DataFrame:
    """Hourly rows of train and validation buoys, each in the years of its own split.

    Raises ``ValueError`` if a test buoy would slip in.
    """
    buoys = split_buoys(cases)
    year = tracks["time"].dt.year
    train = tracks[tracks["id"].isin(buoys.get("train", set()))].assign(split="train")
    in_years = tracks["id"].isin(buoys.get("validation", set())) & year.between(2016, 2018)
    rows = pd.concat([train, tracks[in_years].assign(split="validation")])
    if set(rows["id"]) & buoys.get("test", set()):
        raise ValueError("a test buoy is in the fitting rows")
    return rows.reset_index(drop=True)


def sample_rows(rows: pd.DataFrame, current: Cube, wind: Cube, deep: Cube) -> pd.DataFrame:
    """Add current, wind and 15 m current at every row's position and time."""
    parts = []
    for part in months(rows, "time"):
        start, end = part["time"].min(), part["time"].max()
        near_current, near_wind = windows(current, wind, start, end)
        values = np.hstack(
            [at(near_current, part), at(near_wind, part), at(deep.window(start, end), part)]
        )
        parts.append(part.assign(**dict(zip(SAMPLED, values.T.astype(np.float32), strict=True))))
    return pd.concat(parts).sort_index()


def add_past(cases: pd.DataFrame, current: Cube, wind: Cube, windage: dict) -> pd.DataFrame:
    """Add each case's last-24 h velocity and how wrong current + windage was over that day.

    Both use only the position ``PAST_H`` hours before the start and forcing up to the start.
    Cases without a past position get blanks.
    """
    out = cases.copy()
    for name in ("past_u", "past_v", "err_u", "err_v"):
        out[name] = np.nan
    known = out[out["has_past"]]
    past = velocity_between(known["lat_past"], known["lon_past"], known["lat0"], known["lon0"])
    out.loc[known.index, ["past_u", "past_v"]] = past
    for part in months(known, "t0"):
        begin = part["t0"] - pd.Timedelta(hours=PAST_H)
        near = windows(current, wind, begin.min(), part["t0"].max())
        fraction = np.where(part["drogued"], windage["drogued"], windage["undrogued"])
        guess = advect(
            *near,
            part["lat_past"].to_numpy(),
            part["lon_past"].to_numpy(),
            begin.to_numpy(),
            fraction,
            hours=(PAST_H,),
        ).positions[PAST_H]
        out.loc[part.index, ["err_u", "err_v"]] = velocity_between(
            *guess, part["lat0"].to_numpy(), part["lon0"].to_numpy()
        )
    return out


def track_rows(samples: pd.DataFrame, cases: pd.DataFrame) -> pd.DataFrame:
    """One row per (case, lead hour): the buoy at that hour, with the track frozen at the start."""
    known = cases[cases["has_past"]]
    leads = np.arange(0, LEAD_MAX_H + 1, LEAD_STEP_H)
    keep = ["segment_id", "t0", "drogued", "split", "past_u", "past_v", "err_u", "err_v"]
    out = known.loc[known.index.repeat(len(leads)), keep].reset_index(drop=True)
    out["fix_age_h"] = np.tile(leads, len(known))
    out["time"] = out["t0"] + pd.to_timedelta(out["fix_age_h"], unit="h")
    columns = ["segment_id", "time", "lat", "lon", "ve", "vn", "gap_h", *SAMPLED]
    # the drogue flag stays the one known at the start, as it would be in a real case
    return out.merge(samples[columns], on=["segment_id", "time"], how="inner")


def target(rows: pd.DataFrame, windage: dict) -> np.ndarray:
    """What current + windage misses: (n, 2) velocity in m/s."""
    fraction = np.where(rows["drogued"], windage["drogued"], windage["undrogued"])[:, None]
    velocity = rows[["ve", "vn"]].to_numpy(dtype=float)
    current = rows[["cur_u", "cur_v"]].to_numpy(dtype=float)
    return velocity - current - fraction * rows[["wind_u", "wind_v"]].to_numpy(dtype=float)


def usable(rows: pd.DataFrame) -> pd.DataFrame:
    """Rows whose velocity is close enough to real satellite fixes to learn from."""
    return rows[~(rows["gap_h"] > MAX_GAP_H)].reset_index(drop=True)
