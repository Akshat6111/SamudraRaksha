"""Make the two map files the web app serves: coast.pmtiles and depth.pmtiles.

Run from the repo root:  python web/scripts/build_tiles.py
Needs the free pmtiles tool (github.com/protomaps/go-pmtiles) in ml/data/tools/pmtiles/, or on
PATH. Output goes to the git-ignored ml/data/tiles/.

The coastline is cut from a Protomaps daily build (OpenStreetMap). Sea depth is the Terrain
Tiles "terrarium" set on AWS Open Data, packed as it is.
"""

import argparse
import math
import shutil
import sqlite3
import subprocess
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "ml" / "data" / "tiles"
CACHE = ROOT / "ml" / "data" / "cache" / "terrain"
TOOL = ROOT / "ml" / "data" / "tools" / "pmtiles" / "pmtiles.exe"
TERRAIN_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
# supabase free takes files up to 50 MB
MAX_BYTES = 50 * 1024 * 1024

Box = tuple[float, float, float, float]  # west, south, east, north

# Zoom 9 is the closest the app's map goes; higher zooms pass 50 MB.
COAST_BOX: Box = (74.0, 8.0, 96.0, 24.0)
COAST_MAX_ZOOM = 9
# the whole world far out (the opening globe), the ocean around India closer, our coast closest
DEPTH_AREAS: list[tuple[range, Box]] = [
    (range(0, 4), (-180.0, -85.0511, 180.0, 85.0511)),
    (range(4, 6), (55.0, -5.0, 115.0, 35.0)),
    (range(6, 9), COAST_BOX),
]


def tile_of(lon: float, lat: float, zoom: int) -> tuple[int, int]:
    """The web-map tile holding a point, kept inside the world."""
    side = 2**zoom
    x = int((lon + 180.0) / 360.0 * side)
    y = int((1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * side)
    return min(max(x, 0), side - 1), min(max(y, 0), side - 1)


def tiles_for(box: Box, zoom: int) -> list[tuple[int, int, int]]:
    """Every (zoom, x, y) that touches the box."""
    west, south, east, north = box
    x0, y0 = tile_of(west, north, zoom)
    x1, y1 = tile_of(east, south, zoom)
    return [(zoom, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


def depth_tiles() -> list[tuple[int, int, int]]:
    """All the depth tiles the app ships."""
    return [t for zooms, box in DEPTH_AREAS for z in zooms for t in tiles_for(box, z)]


def fetch(tile: tuple[int, int, int]) -> bytes:
    """One terrain tile, from the cache when it is already there."""
    z, x, y = tile
    path = CACHE / str(z) / str(x) / f"{y}.png"
    if not path.exists():
        with urllib.request.urlopen(TERRAIN_URL.format(z=z, x=x, y=y), timeout=60) as reply:
            data = reply.read()
        path.parent.mkdir(parents=True, exist_ok=True)
        partial = path.with_suffix(".part")
        partial.write_bytes(data)
        partial.replace(path)
    return path.read_bytes()


def write_mbtiles(path: Path, tiles: dict[tuple[int, int, int], bytes]) -> None:
    """An MBTiles file, which the pmtiles tool can convert. Its rows count from the south."""
    path.unlink(missing_ok=True)
    zooms = [z for z, _, _ in tiles]
    db = sqlite3.connect(path)
    with db:
        db.execute("create table metadata (name text, value text)")
        db.execute(
            "create table tiles "
            "(zoom_level integer, tile_column integer, tile_row integer, tile_data blob)"
        )
        db.executemany(
            "insert into metadata values (?, ?)",
            [
                ("name", "depth"),
                ("format", "png"),
                ("minzoom", str(min(zooms))),
                ("maxzoom", str(max(zooms))),
                ("bounds", "-180,-85.0511,180,85.0511"),
                ("attribution", "Terrain Tiles (AWS Open Data)"),
            ],
        )
        db.executemany(
            "insert into tiles values (?, ?, ?, ?)",
            [(z, x, 2**z - 1 - y, data) for (z, x, y), data in sorted(tiles.items())],
        )
    db.close()


def tool() -> str:
    """The pmtiles program; exits with where to get it when it is missing."""
    found = str(TOOL) if TOOL.exists() else shutil.which("pmtiles")
    if not found:
        raise SystemExit(f"get the pmtiles tool from github.com/protomaps/go-pmtiles into {TOOL}")
    return found


def build_coast(build: str) -> Path:
    """Cut our coast out of the named Protomaps daily build, e.g. 20261227."""
    path = OUT / "coast.pmtiles"
    subprocess.run(
        [
            tool(),
            "extract",
            f"https://build.protomaps.com/{build}.pmtiles",
            str(path),
            "--bbox=" + ",".join(str(v) for v in COAST_BOX),
            f"--maxzoom={COAST_MAX_ZOOM}",
        ],
        check=True,
    )
    return path


def build_depth() -> Path:
    """Download the terrain tiles and pack them."""
    wanted = depth_tiles()
    with ThreadPoolExecutor(max_workers=8) as pool:
        tiles = dict(zip(wanted, pool.map(fetch, wanted), strict=True))
    packed = OUT / "depth.mbtiles"
    write_mbtiles(packed, tiles)
    path = OUT / "depth.pmtiles"
    subprocess.run([tool(), "convert", str(packed), str(path)], check=True)
    packed.unlink()
    return path


def main() -> None:
    """Build both files and refuse one that is too big to upload."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build", default="20261227", help="Protomaps daily build date")
    parser.add_argument("--only", choices=("coast", "depth"))
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    made = []
    if args.only != "depth":
        made.append(build_coast(args.build))
    if args.only != "coast":
        made.append(build_depth())
    for path in made:
        size = path.stat().st_size
        print(f"{path.name}: {size / 1024 / 1024:.1f} MB")
        if size > MAX_BYTES:
            raise SystemExit(f"{path.name} is over the 50 MB upload limit")


if __name__ == "__main__":
    main()
