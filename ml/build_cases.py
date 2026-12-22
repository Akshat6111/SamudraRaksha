"""Step 1.4: clean the buoy tracks, cut forecast cases and split them.

Run from the repo root after step 1.2:  python ml/build_cases.py
Writes buoys_clean.parquet, cases.parquet and cases_recent_6h.parquet to ml/data/.
"""

from pathlib import Path

import pandas as pd
from buoys import MAX_JUMP_MS, drop_fast_rows, implied_speed
from cases import assign_split, check_split, drop_gappy, make_cases, split_summary

DATA = Path(__file__).parent / "data"


def build_hourly() -> pd.DataFrame:
    """Clean the hourly tracks, build the split cases and print what was removed."""
    raw = pd.read_parquet(DATA / "buoys_bob.parquet")
    tracks, removed = drop_fast_rows(raw)
    print(f"Rows faster than {MAX_JUMP_MS:g} m/s removed per pass: {removed}")
    for name, df in (("before", raw), ("after", tracks)):
        print(
            f"{name}: {len(df):,} hours, {df['segment_id'].nunique()} segments, "
            f"{df['id'].nunique()} buoys"
        )
    if implied_speed(tracks).max() > MAX_JUMP_MS:
        raise ValueError("a row faster than the limit is left")
    tracks.to_parquet(DATA / "buoys_clean.parquet", index=False)

    every = make_cases(tracks)
    usable = drop_gappy(every)
    split = assign_split(usable, tracks)
    check_split(split)
    print(f"\ncases: {len(every):,}")
    print(f"  dropped for a long gap at start or truth: {len(every) - len(usable):,}")
    print(f"  dropped to keep buoys and windows in one split: {len(usable) - len(split):,}")
    print(f"  kept: {len(split):,}")
    return split.drop(columns="max_gap_h")


def build_recent() -> pd.DataFrame:
    """Cases from the small 6-hourly file, kept apart as an extra check."""
    tracks = pd.read_parquet(DATA / "buoys_bob_recent_6h.parquet")
    print(f"\nrecent 6-hourly rows faster than {MAX_JUMP_MS:g} m/s: ", end="")
    print(int((implied_speed(tracks) > MAX_JUMP_MS).sum()))
    return make_cases(tracks, step_h=6).assign(split="recent").drop(columns="max_gap_h")


def main() -> None:
    """Build both case files and print the counts per split."""
    cases = build_hourly()
    recent = build_recent()
    cases.to_parquet(DATA / "cases.parquet", index=False)
    recent.to_parquet(DATA / "cases_recent_6h.parquet", index=False)
    print(f"\n{split_summary(pd.concat([cases, recent])).T.to_string()}")
    shared = set(cases["id"]) & set(recent["id"])
    print(
        f"\nbuoy ids in two hourly splits: 0 (checked); shared with the recent file: {len(shared)}"
    )


if __name__ == "__main__":
    main()
