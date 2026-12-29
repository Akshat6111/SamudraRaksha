"""Write lib/replay/coast.ts: the small locator map of the replay page.

Run from the repo root:  ml/.venv/Scripts/python web/scripts/build_coast.py

The coast is Natural Earth 1:10m land (public domain), cut to India's east coast and simplified.
The harbours are the ones the approved mockups use (design/final/data/landing-data.js).
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LAND = ROOT / "ml" / "data" / "cache" / "ne_10m_land.geojson"
MOCKUP = ROOT / "design" / "final" / "data" / "landing-data.js"
OUT = ROOT / "web" / "lib" / "replay" / "coast.ts"

WEST, SOUTH, EAST, NORTH = 76.0, 6.0, 92.0, 22.5
TOLERANCE_DEG = 0.08  # about one pixel of the inset
MIN_SPAN_DEG = 0.3  # smaller islands would not be seen

Point = tuple[float, float]


def clip(ring: list[Point], west: float, south: float, east: float, north: float) -> list[Point]:
    """The part of a closed ring inside the box (Sutherland-Hodgman)."""
    for axis, limit, keep_above in (
        (0, west, True),
        (0, east, False),
        (1, south, True),
        (1, north, False),
    ):
        out: list[Point] = []
        for i, here in enumerate(ring):
            before = ring[i - 1]
            inside = (here[axis] >= limit) == keep_above or here[axis] == limit
            was_inside = (before[axis] >= limit) == keep_above or before[axis] == limit
            if inside != was_inside:
                t = (limit - before[axis]) / (here[axis] - before[axis])
                out.append(
                    (before[0] + t * (here[0] - before[0]), before[1] + t * (here[1] - before[1]))
                )
            if inside:
                out.append(here)
        ring = out
    return ring


def simplify(line: list[Point], tolerance: float) -> list[Point]:
    """Fewer points, none further than ``tolerance`` from the line (Douglas-Peucker)."""
    if len(line) < 3:
        return line
    (x1, y1), (x2, y2) = line[0], line[-1]
    length = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5

    def off(p: Point) -> float:
        if not length:
            return ((p[0] - x1) ** 2 + (p[1] - y1) ** 2) ** 0.5
        return abs((x2 - x1) * (y1 - p[1]) - (x1 - p[0]) * (y2 - y1)) / length

    far = max(range(1, len(line) - 1), key=lambda i: off(line[i]))
    if off(line[far]) <= tolerance:
        return [line[0], line[-1]]
    return simplify(line[: far + 1], tolerance)[:-1] + simplify(line[far:], tolerance)


def rings(land: dict) -> list[list[Point]]:
    """The outer rings of the land inside the box, big enough to be seen."""
    out = []
    for feature in land["features"]:
        geometry = feature["geometry"]
        polygons = geometry["coordinates"]
        if geometry["type"] == "Polygon":
            polygons = [polygons]
        for polygon in polygons:
            ring = clip([(x, y) for x, y in polygon[0]], WEST, SOUTH, EAST, NORTH)
            if not ring:
                continue
            xs, ys = [x for x, _ in ring], [y for _, y in ring]
            if max(max(xs) - min(xs), max(ys) - min(ys)) >= MIN_SPAN_DEG:
                out.append(simplify(ring + ring[:1], TOLERANCE_DEG))
    return out


def main() -> None:
    """Write the generated module."""
    text = MOCKUP.read_text(encoding="utf-8")
    harbours = json.loads(text[text.index("=") + 1 :].strip().rstrip(";"))["harbours"]
    coast = [
        [[round(x, 2), round(y, 2)] for x, y in r]
        for r in rings(json.loads(LAND.read_text("utf-8")))
    ]
    data = {
        "box": [WEST, SOUTH, EAST, NORTH],
        "coast": coast,
        "harbours": [
            {"name": h["name"], "at": [round(h["lon"], 4), round(h["lat"], 4)]} for h in harbours
        ],
    }
    packed = json.dumps(data, separators=(",", ":"))
    OUT.write_text(
        "// Written by scripts/build_coast.py from Natural Earth land; do not edit by hand.\n"
        'import type { LngLat } from "@/lib/map/geometry";\n\n'
        "type Coast = {\n"
        "  box: [number, number, number, number];\n"
        "  coast: LngLat[][];\n"
        "  harbours: { name: string; at: LngLat }[];\n"
        "};\n\n"
        f"export const EAST_COAST = {packed} as unknown as Coast;\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"{len(coast)} rings, {sum(map(len, coast))} points, {len(harbours)} harbours")


if __name__ == "__main__":
    main()
