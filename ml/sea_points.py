"""Choose the points at sea where each harbour's forecast is read, and draw them.

Our harbour points are town centres, and a forecast next to the coast looks too calm. So each
harbour gets one point about 10, 25 and 50 km off the coast: the one nearest to the harbour.
The coastline is Natural Earth 1:10m (public domain).

Run from the repo root:  ml/.venv/Scripts/python ml/sea_points.py
Writes api/jobs/sea_points.csv and docs/img/sea_points.png.
"""

import csv
import json
import urllib.request
from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.path import Path as Outline
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
HARBOURS = ROOT / "supabase" / "seed" / "harbours.csv"
COAST = ROOT / "ml" / "data" / "cache" / "ne_10m_land.geojson"
COAST_URL = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"
    "ne_10m_land.geojson"
)
POINTS = ROOT / "api" / "jobs" / "sea_points.csv"
PICTURE = ROOT / "docs" / "img" / "sea_points.png"

OFFSHORE_KM = (10, 25, 50)
TOLERANCE_KM = 0.6  # how close to the wanted distance from the coast a point must be
GRID_DEG = 0.01  # about 1 km
REACH_DEG = 1.5  # how far from a harbour points are looked for
BOX = (76.0, 12.0, 90.0, 23.5)  # west, south, east, north: every harbour and its sea
KM_PER_DEG = 111.2
SCALE = np.array([np.cos(np.radians(18.0)), 1.0]) * KM_PER_DEG  # (lon, lat) degrees to km


def land_rings(path: Path = COAST) -> list[np.ndarray]:
    """The outer rings of the land that reaches into the box, as (lon, lat)."""
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(COAST_URL, path)
    west, south, east, north = BOX
    rings = []
    for feature in json.loads(path.read_text(encoding="utf-8"))["features"]:
        geometry = feature["geometry"]
        shapes = geometry["coordinates"]
        for polygon in shapes if geometry["type"] == "MultiPolygon" else [shapes]:
            ring = np.array(polygon[0], dtype=float)
            low, high = ring.min(axis=0), ring.max(axis=0)
            if low[0] <= east and high[0] >= west and low[1] <= north and high[1] >= south:
                rings.append(ring)
    return rings


def coast_tree(rings: list[np.ndarray], step_km: float = 0.3) -> cKDTree:
    """Points along every coast, no more than ``step_km`` apart, for distance questions."""
    dense = []
    for ring in rings:
        for a, b in zip(ring[:-1], ring[1:], strict=True):
            count = max(1, int(np.ceil(np.hypot(*((b - a) * SCALE)) / step_km)))
            dense.append(a + (b - a) * np.linspace(0, 1, count, endpoint=False)[:, None])
    return cKDTree(np.concatenate(dense) * SCALE)


def on_land(points: np.ndarray, rings: list[np.ndarray]) -> np.ndarray:
    """Which of the (n, 2) lon/lat points are inside a land ring."""
    inside = np.zeros(len(points), dtype=bool)
    low, high = points.min(axis=0), points.max(axis=0)
    for ring in rings:
        if (ring.min(axis=0) <= high).all() and (ring.max(axis=0) >= low).all():
            inside |= Outline(ring).contains_points(points)
    return inside


def offshore_points(
    harbour: tuple[float, float], rings: list[np.ndarray], coast: cKDTree
) -> list[tuple[int, float, float]]:
    """(km off the coast, lat, lon) for each wanted distance, nearest to the (lat, lon) harbour."""
    lat, lon = harbour
    steps = np.arange(-REACH_DEG, REACH_DEG + GRID_DEG / 2, GRID_DEG)
    grid = np.stack(np.meshgrid(lon + steps, lat + steps), axis=-1).reshape(-1, 2)
    away = coast.query(grid * SCALE)[0]
    near = away <= max(OFFSHORE_KM) + TOLERANCE_KM
    grid, away = grid[near], away[near]
    sea = ~on_land(grid, rings)
    grid, away = grid[sea], away[sea]
    chosen = []
    for wanted in OFFSHORE_KM:
        fits = grid[np.abs(away - wanted) <= TOLERANCE_KM]
        if not len(fits):
            raise ValueError(f"no sea {wanted} km off the coast near {harbour}")
        best = fits[np.argmin(np.hypot(*((fits - (lon, lat)) * SCALE).T))]
        chosen.append((wanted, round(float(best[1]), 3), round(float(best[0]), 3)))
    return chosen


def draw(harbours: list[dict], rows: list[tuple], rings: list[np.ndarray], path: Path) -> None:
    """The coast, the harbours and their points, on one map."""
    fig, ax = plt.subplots(figsize=(11, 10), dpi=140)
    ax.set_facecolor("#dbeaf2")
    for ring in rings:
        ax.fill(*ring.T, color="#f1ead9", edgecolor="#14566b", linewidth=0.5)
    colours = {10: "#f7a01c", 25: "#c93a17", 50: "#6e1f0c"}
    for name, wanted, lat, lon in rows:
        home = next(h for h in harbours if h["name"] == name)
        ax.plot([float(home["lon"]), lon], [float(home["lat"]), lat], color="#999", lw=0.5)
        ax.scatter(lon, lat, s=22, color=colours[wanted], zorder=3)
    for home in harbours:
        x, y = float(home["lon"]), float(home["lat"])
        ax.scatter(x, y, s=18, color="#111214", marker="s", zorder=4)
        ax.annotate(home["name"], (x, y), (-4, 3), textcoords="offset points", ha="right", size=8)
    for wanted, colour in colours.items():
        ax.scatter([], [], s=22, color=colour, label=f"about {wanted} km off the coast")
    ax.scatter([], [], s=18, color="#111214", marker="s", label="harbour (town point)")
    ax.legend(loc="lower right")
    ax.set_xlim(79.0, 89.0)
    ax.set_ylim(13.4, 22.4)
    ax.set_aspect(1 / np.cos(np.radians(18.0)))
    ax.set_title("Where each harbour's sea forecast is read (coast: Natural Earth 1:10m)")
    path.parent.mkdir(parents=True, exist_ok=True)
    fig.savefig(path, bbox_inches="tight")
    plt.close(fig)


def main() -> None:
    """Write the points and the picture."""
    with HARBOURS.open(encoding="utf-8") as file:
        harbours = list(csv.DictReader(file))
    rings = land_rings()
    coast = coast_tree(rings)
    rows = [
        (h["name"], *point)
        for h in harbours
        for point in offshore_points((float(h["lat"]), float(h["lon"])), rings, coast)
    ]
    with POINTS.open("w", encoding="utf-8", newline="") as file:
        writer = csv.writer(file, lineterminator="\n")
        writer.writerow(["harbour", "offshore_km", "lat", "lon"])
        writer.writerows(rows)
    draw(harbours, rows, rings, PICTURE)
    print(f"{len(rows)} points for {len(harbours)} harbours")


if __name__ == "__main__":
    main()
