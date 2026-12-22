"""Turn raw Global Drifter Program rows into clean, gap-free buoy segments."""

import numpy as np
import pandas as pd

LAT_MIN, LAT_MAX = 5.0, 23.0
LON_MIN, LON_MAX = 78.0, 99.0
MIN_SEGMENT_H = 72
MAX_SPEED_MS = 5.0  # faster than any real surface current: a bad fix or a fill value
MAX_JUMP_MS = 3.0  # a position change this fast is a bad satellite fix, not drift
EARTH_RADIUS_KM = 6371.0


def in_box(lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
    """Return a mask of the positions inside the training box, edges included."""
    return (lat >= LAT_MIN) & (lat <= LAT_MAX) & (lon >= LON_MIN) & (lon <= LON_MAX)


def clean(df: pd.DataFrame) -> pd.DataFrame:
    """Drop rows without a usable position, time or velocity, and repeated timestamps."""
    ok = (
        df[["time", "lat", "lon", "ve", "vn"]].notna().all(axis=1)
        & (df["ve"].abs() <= MAX_SPEED_MS)
        & (df["vn"].abs() <= MAX_SPEED_MS)
    )
    return df[ok].drop_duplicates(["id", "time"])


def drogued_flag(time: pd.Series, lost: pd.Series) -> pd.Series:
    """True while the drogue is attached.

    A missing loss date means no loss was recorded. NOAA uses 1970-01-01 for buoys it treats as
    undrogued throughout; that date is before any observation, so the comparison covers it.
    """
    return lost.isna() | (time < lost)


def build_segments(df: pd.DataFrame, step_h: int, max_gap_h: int) -> pd.DataFrame:
    """Split each buoy at long gaps and put every segment on a regular time grid.

    Gaps up to ``max_gap_h`` are filled by linear interpolation. Segments shorter than
    ``MIN_SEGMENT_H`` are dropped. ``segment_id`` is ``<buoy id>_<running number>``.
    """
    df = df.sort_values(["id", "time"])
    new_segment = (df["id"] != df["id"].shift()) | (
        df["time"].diff() > pd.Timedelta(hours=max_gap_h)
    )
    pieces = []
    for _, part in df.groupby(new_segment.cumsum(), sort=False):
        part = part.set_index("time")
        grid = pd.date_range(
            part.index[0].ceil(f"{step_h}h"), part.index[-1].floor(f"{step_h}h"), freq=f"{step_h}h"
        )
        if len(grid) == 0 or grid[-1] - grid[0] < pd.Timedelta(hours=MIN_SEGMENT_H):
            continue
        pieces.append(_on_grid(part, grid))
    if not pieces:
        return df.iloc[0:0].assign(segment_id=pd.Series(dtype=str))
    out = pd.concat(pieces, ignore_index=True)
    starts = out.groupby(["id", "seg_start"], sort=True).ngroup()
    number = starts - starts.groupby(out["id"]).transform("min")
    out["segment_id"] = out["id"].astype(str) + "_" + number.astype(str)
    return out.drop(columns="seg_start")


def _on_grid(part: pd.DataFrame, grid: pd.DatetimeIndex) -> pd.DataFrame:
    """Interpolate one segment (indexed by time) onto ``grid``."""
    both = part.reindex(part.index.union(grid))
    moving = [c for c in ("lat", "lon", "ve", "vn") if c in both]
    both[moving] = both[moving].interpolate(method="time")
    # other columns are constant or describe the gap that ends at the next real row
    others = [c for c in both.columns if c not in moving]
    both[others] = both[others].bfill().ffill()
    out = both.loc[grid].rename_axis("time").reset_index()
    out["id"] = out["id"].astype("int64")
    if "drogued" in out:
        out["drogued"] = out["drogued"].astype(bool)
    out["seg_start"] = grid[0]
    return out


def distance_km(
    lat1: np.ndarray, lon1: np.ndarray, lat2: np.ndarray, lon2: np.ndarray
) -> np.ndarray:
    """Great-circle distance between two sets of positions given in degrees."""
    lat1, lon1, lat2, lon2 = (np.radians(v) for v in (lat1, lon1, lat2, lon2))
    half = np.sin((lat2 - lat1) / 2) ** 2
    half += np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    return 2 * EARTH_RADIUS_KM * np.arcsin(np.sqrt(half))


def implied_speed(df: pd.DataFrame) -> pd.Series:
    """Speed (m/s) that each row's move from the row before it needs; NaN at segment starts."""
    ordered = df.sort_values(["segment_id", "time"])
    before = ordered.groupby("segment_id")[["lat", "lon", "time"]].shift()
    seconds = (ordered["time"] - before["time"]).dt.total_seconds()
    km = distance_km(before["lat"], before["lon"], ordered["lat"], ordered["lon"])
    return (km * 1000 / seconds).reindex(df.index)


def drop_fast_rows(df: pd.DataFrame) -> tuple[pd.DataFrame, list[int]]:
    """Remove hourly rows that jump faster than ``MAX_JUMP_MS`` and rebuild those buoys.

    Removing a bad fix can leave its neighbour looking too fast, so this repeats until no row
    is left. Returns the clean tracks and the number of rows removed on each pass.
    """
    removed = []
    while True:
        fast = implied_speed(df) > MAX_JUMP_MS
        if not fast.any():
            return df, removed
        removed.append(int(fast.sum()))
        touched = df["id"].isin(df.loc[fast, "id"])
        kept = df[touched & ~fast].drop(columns="segment_id")
        rebuilt = build_segments(kept, step_h=1, max_gap_h=3)
        df = pd.concat([df[~touched], rebuilt], ignore_index=True)
        df = df.sort_values(["id", "time"], ignore_index=True)


def yearly_summary(df: pd.DataFrame, step_h: int) -> pd.DataFrame:
    """Buoys, segments and hours of data per calendar year."""
    by_year = df.groupby(df["time"].dt.year)
    out = by_year.agg(buoys=("id", "nunique"), segments=("segment_id", "nunique"))
    out["hours"] = by_year.size() * step_h
    out["drogued_share"] = by_year["drogued"].mean().round(2)
    return out.rename_axis("year")
