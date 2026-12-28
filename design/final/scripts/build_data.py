"""The physics drift case the control room draws, and the map helpers the other scripts share.

Run from the repo root:  ml/.venv/Scripts/python design/final/scripts/build_data.py
The boat is made up. Its drift is our own engine on real past currents (GLORYS) and wind from
the Step 1.3 download, so no number on the control-room screens is typed by hand. The coastline
is Natural Earth (public domain), fetched once into the git-ignored ml/data/cache.
"""

import csv
import json
import sys
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

import numpy as np
from contourpy import contour_generator
from sim.engine import run_drift
from sim.forcing import HistoricalForcing
from sim.plan import Team, plan_search
from sim.probability import Grid, area_km2, containment, prob_grid

ROOT = Path(__file__).resolve().parents[3]
sys.path.append(str(ROOT / "ml"))

from check_forcing import glorys_cube, wind_cube  # noqa: E402

DATA_DIR = ROOT / "design" / "final" / "data"
COAST = ROOT / "ml" / "data" / "cache" / "ne_10m_land.geojson"
COAST_URL = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
    "ne_10m_land.geojson"
)
HARBOURS = ROOT / "supabase" / "seed" / "harbours.csv"

# wider than any view, so the edge of the data never shows on a wide screen
SOUTH, NORTH, WEST, EAST = 9.0, 23.0, 74.0, 96.0
LAST_FIX = (16.82, 82.62)  # off Kakinada
FIX_UNCERTAINTY_KM = 1.0
T0 = datetime(2024, 11, 12, 0, 0)  # UTC, 05:30 in India
HOURS = 72
SEARCH_HOUR = 24  # first light the next morning
FRAME_STEP_H = 3
SAMPLE = 900  # particles kept for drawing
LEVELS = (25, 50, 75, 90)
MIN_LOOP_KM2 = 24.0
TEAMS = (
    Team("Patrol boat A", speed_kmh=30, hours=8, sweep_width_km=2.5),
    Team("Patrol boat B", speed_kmh=30, hours=6, sweep_width_km=2.0),
    Team("Fishing boats (4)", speed_kmh=13, hours=8, sweep_width_km=2.0),
)


def outlines(grid: Grid, percent: float) -> list[list[list[float]]]:
    """The edge of the smallest area holding ``percent``, as closed loops of [lon, lat]."""
    mask = containment(grid, percent)
    level = grid.probability[mask].min()
    loops = contour_generator(grid.lons, grid.lats, grid.probability).lines(level * 0.999)
    largest = max(loops, key=loop_area_km2)  # kept even when the whole cloud is tiny
    kept = [loop for loop in loops if loop is largest or loop_area_km2(loop) >= MIN_LOOP_KM2]
    return [round_points(loop) for loop in kept]


def loop_area_km2(loop: np.ndarray) -> float:
    """Shoelace area of a small [lon, lat] loop."""
    x = loop[:, 0] * 111.2 * np.cos(np.radians(loop[:, 1].mean()))
    y = loop[:, 1] * 111.2
    return float(abs(np.dot(x, np.roll(y, 1)) - np.dot(y, np.roll(x, 1))) / 2)


def round_points(points: np.ndarray, places: int = 4) -> list[list[float]]:
    """Coordinates short enough to ship."""
    return np.round(np.asarray(points, dtype=float), places).tolist()


def clip_ring(ring: list, box: tuple[float, float, float, float]) -> list:
    """Cut a polygon ring of [lon, lat] down to (west, south, east, north)."""
    west, south, east, north = box
    for axis, limit, keep_above in ((0, west, True), (0, east, False), (1, south, True),
                                    (1, north, False)):  # fmt: skip
        inside = [(p[axis] >= limit) == keep_above for p in ring]
        out = []
        for i, point in enumerate(ring):
            before = ring[i - 1]
            if inside[i] != inside[i - 1]:
                share = (limit - before[axis]) / (point[axis] - before[axis])
                out.append([before[k] + share * (point[k] - before[k]) for k in (0, 1)])
            if inside[i]:
                out.append(point)
        ring = out
        if not ring:
            break
    return ring


def land() -> list:
    """Coastline polygons inside the mockup box."""
    if not COAST.exists():
        COAST.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(COAST_URL, COAST)
    rings = []
    for feature in json.loads(COAST.read_text(encoding="utf-8"))["features"]:
        geometry = feature["geometry"]
        polygons = geometry["coordinates"]
        for polygon in polygons if geometry["type"] == "MultiPolygon" else [polygons]:
            ring = clip_ring(polygon[0], (WEST, SOUTH, EAST, NORTH))
            if len(ring) > 3:
                rings.append(round_points(np.array(ring)))
    return rings


def harbours() -> list[dict]:
    """The seeded harbours."""
    with HARBOURS.open(encoding="utf-8") as file:
        return [
            {"name": r["name"], "state": r["state"], "lat": float(r["lat"]), "lon": float(r["lon"])}
            for r in csv.DictReader(file)
        ]


def drift() -> dict:
    """Run the made-up case and plan its search."""
    forcing = HistoricalForcing(glorys_cube(), wind_cube())
    result = run_drift(LAST_FIX, FIX_UNCERTAINTY_KM, T0, HOURS, forcing=forcing)
    every = np.linspace(0, result.lat.shape[1] - 1, SAMPLE).astype(int)
    frames = []
    for hour in range(0, HOURS + 1, FRAME_STEP_H):
        grid = prob_grid(result.lat[hour], result.lon[hour])
        frames.append(
            {
                "hour": hour,
                "area50": area_km2(grid, containment(grid, 50)),
                "area90": area_km2(grid, containment(grid, 90)),
                "levels": {str(p): outlines(grid, p) for p in LEVELS},
                "centre": [
                    round(float(result.lon[hour].mean()), 4),
                    round(float(result.lat[hour].mean()), 4),
                ],
                "particles": round_points(
                    np.column_stack([result.lon[hour][every], result.lat[hour][every]]), 3
                ),
            }
        )
    plan = plan_search(prob_grid(result.lat[SEARCH_HOUR], result.lon[SEARCH_HOUR]), TEAMS)
    by_name = {team.name: team for team in TEAMS}
    return {
        "lastFix": [LAST_FIX[1], LAST_FIX[0]],
        "lastFixUtc": T0.isoformat() + "Z",
        "searchHour": SEARCH_HOUR,
        "searchStartUtc": (T0 + timedelta(hours=SEARCH_HOUR)).isoformat() + "Z",
        "mode": result.mode,
        "particlesRun": int(result.lat.shape[1]),
        "landShare": round(result.land_share, 4),
        "frames": frames,
        "plan": {
            "success": round(plan.success, 4),
            "teams": [
                {
                    "name": a.team,
                    "hours": by_name[a.team].hours,
                    "speed": by_name[a.team].speed_kmh,
                    "sweep": by_name[a.team].sweep_width_km,
                    "south": round(a.south, 4),
                    "west": round(a.west, 4),
                    "north": round(a.north, 4),
                    "east": round(a.east, 4),
                    "pod": round(a.pod, 4),
                    "success": round(a.success, 4),
                }
                for a in plan.assignments
            ],
        },
    }


def write_js(path: Path, name: str, data: dict) -> None:
    """A script file, not JSON, so the pages open from disk without a server."""
    body = json.dumps(data, separators=(",", ":"))
    path.write_text(f"window.{name} = {body};\n", encoding="utf-8")
    print(f"{path.relative_to(ROOT)}: {path.stat().st_size / 1024:.0f} KB")


def main() -> None:
    """Write data/drift-data.js."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    data = drift()
    write_js(DATA_DIR / "drift-data.js", "DRIFT", data)
    last, search = data["frames"][-1], data["frames"][SEARCH_HOUR // FRAME_STEP_H]
    print(f"mode {data['mode']}, land share {data['landShare']:.1%}")
    print(
        f"90% area: {search['area90']:.0f} km2 at {SEARCH_HOUR} h, {last['area90']:.0f} at {HOURS}"
    )
    for team in data["plan"]["teams"]:
        chance, cover = team["success"], team["pod"]
        print(f"  {team['name']}: found-it chance {chance:.1%}, coverage {cover:.0%}")
    print(f"  all teams: {data['plan']['success']:.1%}; centre at 72 h {last['centre']}")


if __name__ == "__main__":
    main()
