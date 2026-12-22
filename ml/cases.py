"""Forecast cases cut from buoy tracks, and their split into train, validation and test.

A case is a start position and time, with the true positions 24, 48 and 72 h later.
"""

import numpy as np
import pandas as pd

START_EVERY_H = 6
PAST_H = 24
TRUTH_H = (24, 48, 72)
HORIZON_H = TRUTH_H[-1]
MAX_GAP_H = 3.0  # longer gaps between real fixes make a position too much of a guess
VAL_START = 2016
TEST_START = 2019
SPLITS = ("train", "validation", "test")
DEMO_LAT = (12.0, 22.0)
DEMO_LON = (79.0, 90.0)


def make_cases(tracks: pd.DataFrame, step_h: int = 1) -> pd.DataFrame:
    """Cut a case every ``START_EVERY_H`` hours wherever a segment runs ``HORIZON_H`` more hours.

    ``tracks`` needs a regular ``step_h`` grid inside each segment. The past position is empty
    when the segment is younger than ``PAST_H``. ``max_gap_h`` is the longest gap behind the
    start and truth positions, or NaN when the tracks have no ``gap_h``.
    """
    rows = tracks.sort_values(["segment_id", "time"]).reset_index(drop=True)
    segment = rows.groupby("segment_id")
    out = rows[["id", "segment_id", "time", "lat", "lon", "drogued"]].rename(
        columns={"time": "t0", "lat": "lat0", "lon": "lon0"}
    )
    out["lat_past"] = segment["lat"].shift(PAST_H // step_h)
    out["lon_past"] = segment["lon"].shift(PAST_H // step_h)
    for hours in TRUTH_H:
        out[f"lat{hours}"] = segment["lat"].shift(-hours // step_h)
        out[f"lon{hours}"] = segment["lon"].shift(-hours // step_h)
    if "gap_h" in rows:
        gaps = [rows["gap_h"]] + [segment["gap_h"].shift(-h // step_h) for h in TRUTH_H]
        out["max_gap_h"] = pd.concat(gaps, axis=1).max(axis=1)
    else:
        out["max_gap_h"] = np.nan
    on_time = out["t0"] == out["t0"].dt.floor(f"{START_EVERY_H}h")
    out = out[on_time & out[f"lat{HORIZON_H}"].notna()].reset_index(drop=True)
    out["has_past"] = out["lat_past"].notna()
    out["in_demo_box"] = out["lat0"].between(*DEMO_LAT) & out["lon0"].between(*DEMO_LON)
    out.insert(0, "case_id", out["segment_id"] + "_" + out["t0"].dt.strftime("%Y%m%d%H"))
    return out


def drop_gappy(cases: pd.DataFrame) -> pd.DataFrame:
    """Keep cases whose start and truth positions are all close enough to real fixes."""
    return cases[~(cases["max_gap_h"] > MAX_GAP_H)].reset_index(drop=True)


def _rank(year: pd.Series, val_start: int, test_start: int) -> np.ndarray:
    """0 for train years, 1 for validation years, 2 for test years."""
    return np.select([year >= test_start, year >= val_start], [2, 1], 0)


def assign_split(
    cases: pd.DataFrame,
    tracks: pd.DataFrame,
    val_start: int = VAL_START,
    test_start: int = TEST_START,
) -> pd.DataFrame:
    """Split by year, with every buoy in one split only.

    A buoy belongs to the latest split its track reaches. A case is kept when both its start and
    the end of its 72 h window fall in that split; the rest are dropped.
    """
    last_year = tracks.groupby("id")["time"].max().dt.year
    owner = pd.Series(_rank(last_year, val_start, test_start), index=last_year.index)
    wanted = cases["id"].map(owner).to_numpy()
    end = cases["t0"] + pd.Timedelta(hours=HORIZON_H)
    keep = (_rank(cases["t0"].dt.year, val_start, test_start) == wanted) & (
        _rank(end.dt.year, val_start, test_start) == wanted
    )
    out = cases[keep].copy()
    out["split"] = np.array(SPLITS)[wanted[keep]]
    return out.reset_index(drop=True)


def check_split(cases: pd.DataFrame) -> None:
    """Raise ``ValueError`` if a buoy, a window or a gap breaks the split's promises."""
    if cases.groupby("id")["split"].nunique().max() > 1:
        raise ValueError("a buoy appears in more than one split")
    end = cases["t0"] + pd.Timedelta(hours=HORIZON_H)
    for when in (cases["t0"], end):
        if (np.array(SPLITS)[_rank(when.dt.year, VAL_START, TEST_START)] != cases["split"]).any():
            raise ValueError("a case window leaves the years of its split")
    if (cases["max_gap_h"] > MAX_GAP_H).any():
        raise ValueError("a start or truth position sits in a long gap")
    if cases["case_id"].duplicated().any():
        raise ValueError("case ids are not unique")


def split_summary(cases: pd.DataFrame) -> pd.DataFrame:
    """Cases and buoys per split, overall and for the undrogued and demo-box subgroups."""
    by_split = cases.groupby("split", sort=False)
    out = by_split.agg(cases=("id", "size"), buoys=("id", "nunique"))
    out["drogued_share"] = by_split["drogued"].mean().round(2)
    out["past_share"] = by_split["has_past"].mean().round(2)
    out["jul_sep_share"] = by_split["t0"].agg(lambda t: t.dt.quarter.eq(3).mean()).round(2)
    out["top5_buoy_share"] = (
        by_split["id"].agg(lambda i: i.value_counts().head(5).sum() / len(i)).round(2)
    )
    for name, mask in (("undrogued", ~cases["drogued"]), ("demo", cases["in_demo_box"])):
        part = cases[mask].groupby("split")["id"]
        out[f"{name}_cases"] = part.size().reindex(out.index, fill_value=0)
        out[f"{name}_buoys"] = part.nunique().reindex(out.index, fill_value=0)
    return out.reindex([s for s in (*SPLITS, "recent") if s in out.index])
