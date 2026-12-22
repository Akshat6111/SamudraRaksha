"""Step 1.3 checks: how the stored currents and wind compare with buoys and other products.

Run from the repo root after the downloads:  python ml/check_forcing.py
Prints every number quoted in the docs and saves them to ml/data/forcing/checks/results.json.
"""

import argparse
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd
from forcing import GLORYS_OFFSET_H, Cube
from forcing_tiles import (
    WIND_CHECK_SPAN,
    glorys_tiles,
    smoc_tiles,
    wind_check_tiles,
    wind_tiles,
)

DATA = Path(__file__).parent / "data"
FORCING = DATA / "forcing"
CHECKS = FORCING / "checks"
CURRENT = ("uo", "vo")
SMOC_VARS = ("utotal", "vtotal")
WIND = ("eastward_wind", "northward_wind")
BOOTSTRAP = 2000
# sea points at 0.5-degree cell centres, spread over the box
ERA5_POINTS = (
    (13.25, 82.25), (15.25, 84.25), (17.25, 85.25), (19.25, 87.25), (20.75, 88.75),
    (12.25, 86.25), (9.25, 88.25), (16.25, 89.75), (10.25, 81.25), (18.25, 91.25),
)  # fmt: skip
ERA5_STARTS = ("2006-01-01", "2009-07-01", "2014-04-01", "2019-10-01", "2021-07-01", "2024-01-01")


def paths(part: str, tiles: list) -> list[Path]:
    """Files of the given tiles."""
    return [FORCING / part / f"{t.name}.nc" for t in tiles]


def glorys_cube(offset_h: int = GLORYS_OFFSET_H) -> Cube:
    """All GLORYS tiles."""
    return Cube(paths("currents", glorys_tiles()), CURRENT, step_h=24, offset_h=offset_h)


def wind_cube() -> Cube:
    """All wind tiles."""
    return Cube(paths("wind", wind_tiles()), WIND, step_h=1)


def at(cube: Cube, rows: pd.DataFrame) -> np.ndarray:
    """Cube values at buoy rows, as an (n, 2) array of east and north."""
    got = cube.sample(rows["lat"].values, rows["lon"].values, rows["time"].values)
    return np.column_stack([got[v] for v in cube.variables])


def compare(truth: np.ndarray, guess: np.ndarray) -> dict[str, float]:
    """Vector RMSE, mean speed difference and correlation of both components."""
    error = guess - truth
    out = {
        "rmse_ms": float(np.sqrt((error**2).sum(axis=1).mean())),
        "speed_bias_ms": float(
            (np.linalg.norm(guess, axis=1) - np.linalg.norm(truth, axis=1)).mean()
        ),
    }
    # a constant guess, such as "no current", has no correlation
    if np.ptp(guess, axis=0).all():
        out["corr_east"] = float(np.corrcoef(truth[:, 0], guess[:, 0])[0, 1])
        out["corr_north"] = float(np.corrcoef(truth[:, 1], guess[:, 1])[0, 1])
    return out


def fit_windage(velocity: np.ndarray, current: np.ndarray, wind: np.ndarray) -> float:
    """Least-squares fraction of the wind that best explains what the current misses."""
    return float(((velocity - current) * wind).sum() / (wind**2).sum())


def buoy_interval(
    buoy: np.ndarray, truth: np.ndarray, first: np.ndarray, second: np.ndarray
) -> tuple[float, float]:
    """95% interval of RMSE(first) - RMSE(second), resampling whole buoys."""
    ids = np.unique(buoy)
    squared = [((g - truth) ** 2).sum(axis=1) for g in (first, second)]
    sums = np.array([[s[buoy == i].sum() for s in squared] + [(buoy == i).sum()] for i in ids])
    rng = np.random.default_rng(0)
    draws = sums[rng.integers(0, len(ids), (BOOTSTRAP, len(ids)))].sum(axis=1)
    difference = np.sqrt(draws[:, 0] / draws[:, 2]) - np.sqrt(draws[:, 1] / draws[:, 2])
    low, high = np.percentile(difference, [2.5, 97.5])
    return float(low), float(high)


def currents_check() -> dict:
    """GLORYS against SMOC against buoy velocity, on the rows where all three exist."""
    buoys = pd.read_parquet(DATA / "buoys_bob.parquet")
    tiles = smoc_tiles(buoys)
    glorys, wind = glorys_cube(), wind_cube()
    pieces = []
    for tile in tiles:
        rows = buoys[
            (buoys["segment_id"] == tile.name.removeprefix("smoc_")) & (buoys["time"] >= tile.start)
        ]
        smoc = Cube([FORCING / "smoc" / f"{tile.name}.nc"], SMOC_VARS, step_h=1)
        pieces.append((rows, at(glorys, rows), at(smoc, rows), at(wind, rows)))
    rows = pd.concat([p[0] for p in pieces])
    glorys_uv, smoc_uv, wind_uv = (np.vstack([p[i] for p in pieces]) for i in (1, 2, 3))
    truth = rows[["ve", "vn"]].to_numpy(dtype=float)
    out = {
        "rows": len(rows),
        "buoys": int(rows["id"].nunique()),
        "segments": int(rows["segment_id"].nunique()),
        "from": str(rows["time"].min()),
        "to": str(rows["time"].max()),
        "drogued_share": float(rows["drogued"].mean()),
        "no_current": compare(truth, np.zeros_like(truth)),
    }
    with_wind = {}
    for name, current in (("glorys", glorys_uv), ("smoc", smoc_uv)):
        out[name] = compare(truth, current)
        alpha = fit_windage(truth, current, wind_uv)
        with_wind[name] = current + alpha * wind_uv
        out[f"{name}_plus_wind"] = compare(truth, with_wind[name]) | {"windage": alpha}
    ids = rows["id"].to_numpy()
    out["rmse_glorys_minus_smoc_95ci"] = buoy_interval(ids, truth, glorys_uv, smoc_uv)
    out["rmse_glorys_minus_smoc_plus_wind_95ci"] = buoy_interval(
        ids, truth, with_wind["glorys"], with_wind["smoc"]
    )
    return out


def timestamp_check() -> dict:
    """Which hour of its date a GLORYS daily mean fits best, judged by buoy velocity."""
    buoys = pd.read_parquet(DATA / "buoys_bob.parquet")
    smooth = buoys.groupby("segment_id")[["ve", "vn"]].transform(
        lambda s: s.rolling(25, center=True, min_periods=25).mean()
    )
    buoys = buoys.assign(ve=smooth["ve"], vn=smooth["vn"]).dropna(subset=["ve", "vn"]).iloc[::6]
    truth = buoys[["ve", "vn"]].to_numpy(dtype=float)
    out = {"rows": len(buoys)}
    for offset in (-12, 0, 12, 24, 36):
        out[f"rmse_offset_{offset}h"] = compare(truth, at(glorys_cube(offset), buoys))["rmse_ms"]
    return out


def wind_join_check() -> dict:
    """Older (0.25 degree) against newer (0.125 degree) wind at 2007 buoy positions."""
    buoys = pd.read_parquet(DATA / "buoys_bob.parquet", columns=["time", "lat", "lon"])
    rows = buoys[buoys["time"].between(*(pd.Timestamp(t) for t in WIND_CHECK_SPAN))]
    old = Cube(paths("wind_check", wind_check_tiles()), WIND, step_h=1)
    new_wind, old_wind = at(wind_cube(), rows), at(old, rows)
    return {"rows": len(rows)} | compare(new_wind, old_wind)


def open_meteo(start: str) -> list[dict]:
    """Two weeks of ERA5 wind at the check points, cached so a rerun makes no calls."""
    cache = CHECKS / f"era5_{start}.json"
    if cache.exists():
        return json.loads(cache.read_text())
    query = urllib.parse.urlencode(
        {
            "latitude": ",".join(str(p[0]) for p in ERA5_POINTS),
            "longitude": ",".join(str(p[1]) for p in ERA5_POINTS),
            "start_date": start,
            "end_date": str((pd.Timestamp(start) + pd.Timedelta(days=13)).date()),
            "hourly": "wind_speed_10m,wind_direction_10m",
            "wind_speed_unit": "ms",
            "models": "era5",
        }
    )
    request = urllib.request.Request(
        f"https://archive-api.open-meteo.com/v1/archive?{query}",
        headers={"User-Agent": "student-project/0.1"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        body = json.load(response)
    cache.write_text(json.dumps(body))
    time.sleep(2)
    return body


def era5_check() -> dict:
    """Copernicus wind against plain ERA5 10 m wind from Open-Meteo."""
    cube = wind_cube()
    ours, theirs = [], []
    for start in ERA5_STARTS:
        for (lat, lon), place in zip(ERA5_POINTS, open_meteo(start), strict=True):
            hourly = place["hourly"]
            times = np.array(hourly["time"], dtype="datetime64[ns]")
            speed = np.array(hourly["wind_speed_10m"], dtype=float)
            toward = np.radians(np.array(hourly["wind_direction_10m"], dtype=float) + 180)
            theirs.append(np.column_stack([speed * np.sin(toward), speed * np.cos(toward)]))
            got = cube.sample(lat, lon, times)
            ours.append(np.column_stack([got[v] for v in WIND]))
    truth, guess = np.vstack(theirs), np.vstack(ours)
    ok = np.isfinite(truth).all(axis=1)
    out = {"values": int(ok.sum()), "points": len(ERA5_POINTS), "periods": len(ERA5_STARTS)}
    out["mean_speed_era5_ms"] = float(np.linalg.norm(truth[ok], axis=1).mean())
    return out | compare(truth[ok], guess[ok])


CHECK_LIST = {
    "currents": currents_check,
    "timestamp": timestamp_check,
    "wind_join": wind_join_check,
    "era5": era5_check,
}


def main() -> None:
    """Run the chosen checks and save their numbers."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", choices=list(CHECK_LIST))
    args = parser.parse_args()
    CHECKS.mkdir(parents=True, exist_ok=True)
    out = CHECKS / "results.json"
    results = json.loads(out.read_text()) if out.exists() else {}
    for name, check in CHECK_LIST.items():
        if args.only in (None, name):
            results[name] = check()
            print(f"\n== {name} ==\n{json.dumps(results[name], indent=2)}", flush=True)
            out.write_text(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
