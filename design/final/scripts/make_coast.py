"""Draw the coastline backdrop of the family card from Natural Earth (public domain).

Run from the repo root: ml/.venv/Scripts/python design/final/scripts/make_coast.py
The line is the Andhra and Odisha coast, drawn flat: longitude is shrunk by cos(17 degrees).
"""

import json

import numpy as np
from build_data import COAST, ROOT, land

OUT = ROOT / "design" / "final" / "coast.svg"
NORTH_END = (85.069509, 19.372138)  # lon, lat
SOUTH_END = (80.178477, 14.605780)
WIDTH = 1000
LATITUDE = 17.0
MARGIN = 10


def coast_line(ring: np.ndarray) -> np.ndarray:
    """The stretch of a coast ring from the vertex nearest one end to the one nearest the other."""
    start, stop = (int(np.argmin(np.hypot(*(ring - end).T))) for end in (NORTH_END, SOUTH_END))
    return ring[start : stop + 1]


def to_picture(line: np.ndarray) -> np.ndarray:
    """Longitude and latitude to picture units, ``WIDTH`` wide, north at the top."""
    scale = WIDTH / np.ptp(line[:, 0])
    x = (line[:, 0] - line[:, 0].min()) * scale
    y = (line[:, 1].max() - line[:, 1]) * scale / np.cos(np.radians(LATITUDE))
    return np.column_stack([x, y])


def main() -> None:
    """Write coast.svg beside the pages."""
    if not COAST.exists():
        land()  # fetches the coastline into ml/data/cache
    features = json.loads(COAST.read_text(encoding="utf-8"))["features"]
    rings = [
        polygon[0]
        for f in features
        for polygon in (
            f["geometry"]["coordinates"]
            if f["geometry"]["type"] == "MultiPolygon"
            else [f["geometry"]["coordinates"]]
        )
    ]
    points = to_picture(coast_line(np.array(max(rings, key=len))))
    path = "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in points)
    view = (
        f"-{MARGIN} -{MARGIN} {WIDTH + 2 * MARGIN} {int(np.ceil(points[:, 1].max())) + 2 * MARGIN}"
    )
    OUT.write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{view}" '
        f'preserveAspectRatio="xMidYMid slice"><path d="{path}" fill="none" stroke="#dccfb9" '
        'stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>\n',
        encoding="utf-8",
        newline="\n",
    )
    print(f"{OUT.name}: {len(points)} points")


if __name__ == "__main__":
    main()
