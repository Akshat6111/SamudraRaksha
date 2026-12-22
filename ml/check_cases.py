"""Step 1.4 checks: the numbers behind the gap rule and the split, and a second look at cases.

Run from the repo root after build_cases.py:  python ml/check_cases.py
Prints every number quoted in the docs and saves them to ml/data/case_checks.json.
"""

import json
from pathlib import Path

import numpy as np
import pandas as pd
from buoys import build_segments, distance_km
from cases import TEST_START, VAL_START, assign_split, drop_gappy, make_cases, split_summary

DATA = Path(__file__).parent / "data"
SAMPLE = 200
# validation start year, test start year
SPLIT_OPTIONS = ((VAL_START, TEST_START), (2018, 2019), (2019, 2020))


def gap_options(tracks: pd.DataFrame) -> dict:
    """Cases lost under each way of treating rows in a gap longer than 3 h."""
    every = make_cases(tracks)
    removed = build_segments(
        tracks[~(tracks["gap_h"] > 3)].drop(columns="segment_id"), step_h=1, max_gap_h=3
    )
    split_tracks = make_cases(removed)
    return {
        "rows_in_long_gaps_share": float((tracks["gap_h"] > 3).mean()),
        "longest_gap_h": float(tracks["gap_h"].max()),
        "keep_all": {"cases": len(every), "buoys": int(every["id"].nunique())},
        "skip_start_and_truth": {
            "cases": len(drop_gappy(every)),
            "buoys": int(drop_gappy(every)["id"].nunique()),
        },
        "drop_rows_and_split": {
            "cases": len(split_tracks),
            "buoys": int(split_tracks["id"].nunique()),
        },
        "median_24h_drift_km": float(
            np.median(distance_km(every["lat0"], every["lon0"], every["lat24"], every["lon24"]))
        ),
    }


def interpolation_error(tracks: pd.DataFrame, gap_h: int = 12) -> dict:
    """Error of a straight line across ``gap_h``, at its middle, on well-observed rows."""
    segment = tracks.groupby("segment_id")
    half = gap_h // 2
    observed = tracks["gap_h"].rolling(gap_h + 1, center=True).max() <= 1.1
    before = segment[["lat", "lon"]].shift(half)
    after = segment[["lat", "lon"]].shift(-(gap_h - half))
    ok = observed & before["lat"].notna() & after["lat"].notna()
    middle = before + (after - before) * (half / gap_h)
    error = distance_km(
        middle.loc[ok, "lat"], middle.loc[ok, "lon"], tracks.loc[ok, "lat"], tracks.loc[ok, "lon"]
    )
    return {
        "gap_h": gap_h,
        "rows": int(ok.sum()),
        "median_km": float(error.median()),
        "p95_km": float(error.quantile(0.95)),
    }


def split_options(tracks: pd.DataFrame) -> dict:
    """The split summary for the chosen years and the rejected ones."""
    usable = drop_gappy(make_cases(tracks))
    out = {}
    for val_start, test_start in SPLIT_OPTIONS:
        split = assign_split(usable, tracks, val_start, test_start)
        out[f"validation_from_{val_start}_test_from_{test_start}"] = {
            "cases_dropped": len(usable) - len(split),
            "splits": split_summary(split).to_dict(orient="index"),
        }
    return out


def sample_check(tracks: pd.DataFrame) -> dict:
    """Look up random saved cases row by row in the tracks, without the case-building code."""
    cases = pd.read_parquet(DATA / "cases.parquet").sample(SAMPLE, random_state=0)
    rows = tracks.set_index(["id", "time"]).sort_index()
    wrong = 0
    for case in cases.itertuples():
        for hours, suffix in ((0, "0"), (24, "24"), (48, "48"), (72, "72"), (-24, "_past")):
            saved = (getattr(case, f"lat{suffix}"), getattr(case, f"lon{suffix}"))
            key = (case.id, case.t0 + pd.Timedelta(hours=hours))
            found = key in rows.index and rows.at[key, "segment_id"] == case.segment_id
            if not found:
                wrong += not (hours < 0 and np.isnan(saved[0]))
                continue
            row = rows.loc[key]
            wrong += not np.allclose(saved, (row["lat"], row["lon"]))
            wrong += hours >= 0 and row["gap_h"] > 3
    if wrong:
        raise ValueError(f"{wrong} positions in the sample do not match the tracks")
    return {"cases_checked": len(cases), "positions_wrong": int(wrong)}


def main() -> None:
    """Run every check, print the numbers and save them."""
    tracks = pd.read_parquet(DATA / "buoys_clean.parquet")
    results = {}
    for name, check in (
        ("sample", sample_check),
        ("gap_options", gap_options),
        ("interpolation", interpolation_error),
        ("split_options", split_options),
    ):
        results[name] = check(tracks)
        print(f"\n== {name} ==\n{json.dumps(results[name], indent=2)}", flush=True)
    (DATA / "case_checks.json").write_text(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
