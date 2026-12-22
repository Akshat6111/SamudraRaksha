"""Step 1.3: download current and wind history from Copernicus Marine.

Run from the repo root:  python ml/02_get_forcing.py --part currents --dry-run
Needs a one-time ``copernicusmarine login``. Finished tiles are skipped, so a rerun resumes.
"""

import argparse
import json
import logging
import shutil
import time
from datetime import UTC, datetime
from pathlib import Path

import copernicusmarine
import pandas as pd
import xarray as xr
from forcing_tiles import (
    LAT_RANGE,
    LON_RANGE,
    Tile,
    glorys_15m_tiles,
    glorys_tiles,
    smoc_tiles,
    stokes_tiles,
    wind_check_tiles,
    wind_tiles,
)

ROOT = Path(__file__).parent / "data" / "forcing"
TMP = ROOT / "tmp"
MIN_FREE_GB = 8.0
MAX_NETWORK_GB = 20.0
BUOYS = Path(__file__).parent / "data" / "buoys_bob.parquet"


def smoc_windows() -> list[Tile]:
    """SMOC windows, which depend on where the downloaded buoys went."""
    return smoc_tiles(pd.read_parquet(BUOYS, columns=["time", "lat", "lon", "segment_id"]))


PARTS = {
    "currents": glorys_tiles,
    "currents_15m": glorys_15m_tiles,
    "wind": wind_tiles,
    "smoc": smoc_windows,
    "stokes": stokes_tiles,
    "wind_check": wind_check_tiles,
}
# m/s per int16 step
SCALE = {
    "currents": 0.001,
    "currents_15m": 0.001,
    "wind": 0.01,
    "smoc": 0.001,
    "wind_check": 0.01,
    "stokes": 0.001,
}


def free_gb() -> float:
    """Free space on the drive that holds the data."""
    return shutil.disk_usage(Path(__file__).parent).free / 1e9


def check_space(tile: Tile) -> None:
    """Stop before a tile if its temporary and final files could eat into the reserve."""
    needed = 2 * tile.raw_mb() / 1e3
    if free_gb() - needed < MIN_FREE_GB:
        raise SystemExit(
            f"Stopping: {free_gb():.1f} GB free, {tile.name} may need {needed:.1f} GB and "
            f"{MIN_FREE_GB:.0f} GB must stay free."
        )


def fetch(tile: Tile, part: str) -> None:
    """Download one tile to a temporary folder, save it compressed, then delete the temp files."""
    out = ROOT / part / f"{tile.name}.nc"
    check_space(tile)
    TMP.mkdir(parents=True, exist_ok=True)
    product = tile.product
    # one model level; a narrow range around it, as asking from 0 m makes the toolbox warn
    level = product.depth_m
    depth = {} if level is None else {"minimum_depth": level, "maximum_depth": level + 0.01}
    started = time.monotonic()
    try:
        response = copernicusmarine.subset(
            dataset_id=product.dataset_id,
            dataset_version=product.version,
            variables=list(product.variables),
            minimum_latitude=tile.lat[0] - 1e-3,
            maximum_latitude=tile.lat[1] + 1e-3,
            minimum_longitude=tile.lon[0] - 1e-3,
            maximum_longitude=tile.lon[1] + 1e-3,
            start_datetime=tile.start.isoformat(),
            end_datetime=tile.end.isoformat(),
            service="arco-time-series",
            output_directory=TMP,
            output_filename=f"{tile.name}.nc",
            overwrite=True,
            disable_progress_bar=True,
            **depth,
        )
        save(Path(response.file_path), tile, out, SCALE[part])
    finally:
        shutil.rmtree(TMP, ignore_errors=True)
    record(tile, part, out, time.monotonic() - started)


def save(raw: Path, tile: Tile, out: Path, scale: float) -> None:
    """Drop the depth axis, average if asked, check the shape and write packed int16."""
    with xr.open_dataset(raw, engine="h5netcdf") as ds:
        if "depth" in ds.dims:
            ds = ds.isel(depth=0, drop=True)
        ds = ds[list(tile.product.variables)].load()
    got = tuple(ds.sizes[d] for d in ("time", "latitude", "longitude"))
    if got != tile.shape():
        raise SystemExit(f"{tile.name}: expected (time, lat, lon) {tile.shape()}, got {got}")
    if tile.coarsen > 1:
        ds = ds.coarsen(latitude=tile.coarsen, longitude=tile.coarsen).mean()
        ds = ds.sel(latitude=slice(*LAT_RANGE), longitude=slice(*LON_RANGE))
    packed = {"dtype": "int16", "scale_factor": scale, "_FillValue": -32768}
    for name in ds.variables:
        ds[name].encoding = {}
    out.parent.mkdir(parents=True, exist_ok=True)
    partial = out.with_suffix(".part")
    ds.to_netcdf(
        partial,
        engine="h5netcdf",
        encoding={v: packed | {"zlib": True, "complevel": 4} for v in tile.product.variables},
    )
    partial.replace(out)


def record(tile: Tile, part: str, out: Path, seconds: float) -> None:
    """Add the tile to the manifest, so the dataset versions behind the files are known."""
    path = ROOT / "manifest.json"
    manifest = json.loads(path.read_text()) if path.exists() else {}
    manifest[f"{part}/{out.name}"] = {
        "dataset_id": tile.product.dataset_id,
        "version": tile.product.version,
        "start": tile.start.isoformat(),
        "end": tile.end.isoformat(),
        "lat": list(tile.lat),
        "lon": list(tile.lon),
        "coarsen": tile.coarsen,
        "bytes": out.stat().st_size,
        "seconds": round(seconds, 1),
        "downloaded_utc": datetime.now(UTC).isoformat(timespec="seconds"),
    }
    partial = path.with_suffix(".part")
    partial.write_text(json.dumps(manifest, indent=2))
    partial.replace(path)


def plan(tiles: list[Tile], part: str) -> list[Tile]:
    """Print what is left to download and return it."""
    missing = [t for t in tiles if not (ROOT / part / f"{t.name}.nc").exists()]
    network = sum(t.network_mb() for t in missing) / 1e3
    disk = sum(t.raw_mb() / t.coarsen**2 for t in missing) / 1e3
    print(f"{part}: {len(tiles)} tiles, {len(missing)} to download")
    print(f"  network read about {network:.1f} GB; on disk at most {disk:.1f} GB")
    print(f"  free now {free_gb():.1f} GB; always keeping {MIN_FREE_GB:.0f} GB free")
    if network > MAX_NETWORK_GB:
        raise SystemExit(f"Estimate is over {MAX_NETWORK_GB:.0f} GB: not downloading.")
    return missing


def main() -> None:
    """Plan and download one part."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--part", choices=list(PARTS), required=True)
    parser.add_argument("--dry-run", action="store_true", help="print sizes only")
    parser.add_argument("--only", help="download just the tile with this name")
    parser.add_argument("--max-minutes", type=float, help="start no new tile after this long")
    args = parser.parse_args()
    logging.getLogger("copernicusmarine").setLevel(logging.WARNING)
    tiles = PARTS[args.part]()
    missing = plan(tiles, args.part)
    if args.dry_run:
        return
    if args.only:
        missing = [t for t in missing if t.name == args.only]
    begun = time.monotonic()
    for number, tile in enumerate(missing, 1):
        if args.max_minutes and time.monotonic() - begun > args.max_minutes * 60:
            print(f"Time limit reached: {len(missing) - number + 1} tiles left. Rerun to resume.")
            break
        started = time.monotonic()
        fetch(tile, args.part)
        size = (ROOT / args.part / f"{tile.name}.nc").stat().st_size / 1e6
        print(
            f"[{number}/{len(missing)}] {tile.name}: {time.monotonic() - started:.0f} s, "
            f"{size:.0f} MB saved, {free_gb():.1f} GB free",
            flush=True,
        )


if __name__ == "__main__":
    main()
