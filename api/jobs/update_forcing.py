"""Daily job: build ``forcing_latest.npz`` and upload it to the private ``forcing`` bucket.

Run from ``api/``:  python -m jobs.update_forcing [--dry-run]
Needs ``SUPABASE_URL``, ``SUPABASE_SECRET_KEY`` (not for a dry run) and a Copernicus login.
A file that fails any check is not uploaded, so the previous one stays in use.
"""

import argparse
import os
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

import numpy as np
from service.bucket import FORCING_BUCKET, FORCING_FILE, SupabaseBucket
from sim.forcing import ArrayCube, ForecastForcing

from jobs import currents, wind

PAST_DAYS = 14  # a drift covers up to 240 h and starts at a fix that may be days old
AHEAD_DAYS = 6
MAX_MB = 20.0
MIN_SEA_SHARE = 0.4  # of the current grid; the box is about 0.6 sea
MAX_CURRENT_MS = 5.0
MAX_WIND_MS = 80.0


def period(today: date) -> tuple[date, date]:
    """The first and last day whose hours the file must cover."""
    return today - timedelta(days=PAST_DAYS), today + timedelta(days=AHEAD_DAYS)


def build(today: date) -> ForecastForcing:
    """Download currents and wind at the same time."""
    first, last = period(today)
    one = timedelta(days=1)
    with ThreadPoolExecutor(max_workers=2) as pool:
        # midday values: one more day at each end covers the first and last hours
        current = pool.submit(currents.fetch, first - one, last + one)
        air = pool.submit(wind.fetch, first, last)
        return ForecastForcing(current.result(), air.result(), made_at=_now())


def check(forcing: ForecastForcing, today: date) -> None:
    """Raise ``ValueError`` unless the whole period is there with believable values."""
    first, last = period(today)
    forcing.require(np.datetime64(first, "h"), np.datetime64(last, "h") + np.timedelta64(23, "h"))
    cur, air = forcing.current, forcing.wind
    assert isinstance(cur, ArrayCube) and isinstance(air, ArrayCube)
    for name, cube in (("current", cur), ("wind", air)):
        if (np.diff(cube.times) != cube.step_ns).any():
            raise ValueError(f"the {name} data has a gap in time")
    sea = np.isfinite(cur.data["u"][0]) & np.isfinite(cur.data["v"][0])
    if sea.mean() < MIN_SEA_SHARE:
        raise ValueError(f"only {sea.mean():.0%} of the current grid has values")
    if any(not np.isfinite(a[:, sea]).all() for a in cur.data.values()):
        raise ValueError("the current data is missing values at sea")
    if any(not np.isfinite(a).all() for a in air.data.values()):
        raise ValueError("the wind data is missing values")
    for name, cube, most in (("current", cur, MAX_CURRENT_MS), ("wind", air, MAX_WIND_MS)):
        fastest = np.nanmax(np.hypot(cube.data["u"], cube.data["v"]))
        if fastest > most:
            raise ValueError(f"a {name} speed of {fastest:.0f} m/s is not believable")


def write(forcing: ForecastForcing, path: Path) -> float:
    """Save the file and return its size in MB; raise if it is too big."""
    forcing.save(path)
    size = path.stat().st_size / 1e6
    if size > MAX_MB:
        raise ValueError(f"the file is {size:.1f} MB and the limit is {MAX_MB:.0f} MB")
    return size


def main() -> None:
    """Build, check and upload."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="do not upload")
    parser.add_argument("--out", type=Path, help="keep the file here")
    args = parser.parse_args()
    bucket = None
    if not args.dry_run:  # fail on a missing setting before the long download
        url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]
        bucket = SupabaseBucket(url.rstrip("/"), key, FORCING_BUCKET)
    started = time.monotonic()
    today = _now().astype("datetime64[D]").item()
    forcing = build(today)
    check(forcing, today)
    with tempfile.TemporaryDirectory() as folder:
        path = args.out or Path(folder) / FORCING_FILE
        size = write(forcing, path)
        if bucket:
            bucket.put(FORCING_FILE, path)
    first, last = period(today)
    print(
        f"{'uploaded' if bucket else 'built (not uploaded)'} {FORCING_FILE}: {first} to {last}, "
        f"{size:.1f} MB, {time.monotonic() - started:.0f} s"
    )


def _now() -> np.datetime64:
    return np.datetime64(datetime.now(UTC).replace(tzinfo=None), "s")


if __name__ == "__main__":
    main()
