"""Step 1.2: download Bay of Bengal drifter buoys from NOAA's public AWS bucket.

Run from the repo root:  python ml/01_get_buoys.py
Only rows inside the box are saved. Each downloaded chunk is cached, so a rerun resumes.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
import s3fs
import xarray as xr
from buoys import build_segments, clean, drogued_flag, in_box, yearly_summary

DATA = Path(__file__).parent / "data"
BUCKET = "noaa-oar-hourly-gdp-pds"
CHUNK = 385_186  # size of the hourly store's chunks; also a good block for the 6-hourly one
WORKERS = 6


@dataclass(frozen=True)
class Source:
    """One NOAA product and the file it becomes."""

    name: str
    store: str
    out: str
    start: str
    end: str
    step_h: int
    max_gap_h: int


SOURCES = (
    Source("hourly", "latest/gdp-v2.01.1.zarr", "buoys_bob.parquet", "2005-01-01",
           "2022-11-01", 1, 3),
    Source("recent_6h", "experimental/gdp6h_ragged_may25.zarr", "buoys_bob_recent_6h.parquet",
           "2022-11-01", "2026-01-01", 6, 12),
)  # fmt: skip


def open_store(path: str) -> xr.Dataset:
    """Open a zarr store from the public bucket without credentials."""
    fs = s3fs.S3FileSystem(anon=True)
    return xr.open_zarr(s3fs.S3Map(f"{BUCKET}/{path}", s3=fs), chunks=None)


def fetch_chunk(ds: xr.Dataset, source: Source, index: int, traj: pd.DataFrame) -> pd.DataFrame:
    """Return the in-box rows of one chunk of observations."""
    part = slice(index * CHUNK, min((index + 1) * CHUNK, ds.sizes["obs"]))
    lat = ds["lat"][part].values
    lon = ds["lon"][part].values
    keep = np.flatnonzero(in_box(lat, lon))
    if keep.size == 0:
        return pd.DataFrame()
    time = ds["time"][part].values[keep]
    wanted = (time >= np.datetime64(source.start)) & (time < np.datetime64(source.end))
    keep, time = keep[wanted], time[wanted]
    if keep.size == 0:
        return pd.DataFrame()
    rows = pd.DataFrame({"time": time, "lat": lat[keep], "lon": lon[keep]})
    names = ["ve", "vn", "drogue_status"] + (["gap"] if source.name == "hourly" else [])
    for name in names:
        rows[name] = ds[name][part].values[keep]
    owner = np.searchsorted(traj["end"].to_numpy(), keep + part.start, side="right")
    rows["id"] = traj["id"].to_numpy()[owner]
    rows["drogue_lost_date"] = traj["drogue_lost_date"].to_numpy()[owner]
    return rows


def download(source: Source, max_chunks: int | None) -> pd.DataFrame:
    """Download every chunk of a source, reusing cached ones, and join the in-box rows."""
    cache = DATA / "cache" / source.name
    cache.mkdir(parents=True, exist_ok=True)
    ds = open_store(source.store)
    traj = pd.DataFrame(
        {
            "id": ds["id"].values.astype("int64"),
            "end": np.cumsum(ds["rowsize"].values.astype("int64")),
            "drogue_lost_date": ds["drogue_lost_date"].values,
        }
    )
    total = -(-ds.sizes["obs"] // CHUNK)
    wanted = range(total if max_chunks is None else min(total, max_chunks))
    paths = {i: cache / f"chunk_{i:04d}.parquet" for i in wanted}
    missing = [i for i, path in paths.items() if not path.exists()]
    print(f"{source.name}: {len(paths)} chunks, {len(missing)} to download", flush=True)

    def save(index: int) -> None:
        rows = fetch_chunk(ds, source, index, traj)
        tmp = paths[index].with_suffix(".tmp")
        rows.to_parquet(tmp, index=False)
        tmp.replace(paths[index])

    with ThreadPoolExecutor(WORKERS) as pool:
        jobs = [pool.submit(save, i) for i in missing]
        for done, job in enumerate(as_completed(jobs), 1):
            job.result()
            if done % 20 == 0 or done == len(jobs):
                print(f"{source.name}: {done}/{len(jobs)} chunks", flush=True)

    frames = [pd.read_parquet(path) for path in paths.values()]
    frames = [f for f in frames if not f.empty]
    if not frames:
        raise SystemExit(f"{source.name}: no rows in the box in these chunks")
    return pd.concat(frames, ignore_index=True)


def process(source: Source, raw: pd.DataFrame) -> pd.DataFrame:
    """Clean raw rows, flag the drogue and build segments, printing what was removed."""
    rows = clean(raw)
    print(f"{source.name}: {len(raw):,} rows in box, {len(rows):,} after cleaning")
    rows = rows.assign(drogued=drogued_flag(rows["time"], rows["drogue_lost_date"]))
    lost = rows["drogue_lost_date"]
    kind = np.select(
        [lost.isna(), lost <= pd.Timestamp("1970-01-01")], ["missing", "1970"], "dated"
    )
    agree = (rows["drogued"] == rows["drogue_status"]).groupby(kind).agg(["size", "mean"])
    print(f"Our drogued flag vs NOAA drogue_status, by loss-date type:\n{agree.round(3)}")
    rows = rows.drop(columns="drogue_status")
    if "gap" in rows:
        rows = rows.assign(gap_h=rows.pop("gap") / 3600)
    out = build_segments(rows, source.step_h, source.max_gap_h)
    if "gap_h" in out:
        print(f"Rows in a gap of more than 3 h between real fixes: {(out['gap_h'] > 3).mean():.1%}")
    return out


def report(source: Source, df: pd.DataFrame) -> None:
    """Print the counts required by the step's checks."""
    print(f"\n== {source.out} ==")
    print(f"buoys: {df['id'].nunique()}  segments: {df['segment_id'].nunique()}")
    print(f"hours: {len(df) * source.step_h:,}  from {df['time'].min()} to {df['time'].max()}")
    print(yearly_summary(df, source.step_h).to_string(), flush=True)


def main() -> None:
    """Download, clean and save both buoy sources."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", choices=[s.name for s in SOURCES])
    parser.add_argument("--max-chunks", type=int, help="trial run: nothing is saved as output")
    args = parser.parse_args()
    for source in SOURCES:
        if args.source not in (None, source.name):
            continue
        df = process(source, download(source, args.max_chunks))
        if args.max_chunks is None:
            df.to_parquet(DATA / source.out, index=False)
        report(source, df)


if __name__ == "__main__":
    main()
