"""Trace the current lines the hero art was painted from, for the drifting particles.

Run from the repo root: ml/.venv/Scripts/python design/final/scripts/make_flow.py
"""

import json

import numpy as np
import xarray as xr
from make_art import EAST, FORCING, HEIGHT, NORTH, SITE, SOUTH, WEST, WIDTH, field


def main() -> None:
    """Write data/flow.js: each line as pixel points on art.jpg, with its current speed in m/s."""
    rng = np.random.default_rng(11)
    lons = np.linspace(WEST, EAST, WIDTH)
    lats = np.linspace(NORTH, SOUTH, HEIGHT)
    with xr.open_dataset(FORCING / "static" / "deptho.nc") as ds:
        sea = field(ds["deptho"].notnull().astype(float).load(), lons, lats) > 0.5
    parts = []
    for tile in ("y062", "y066", "y070", "y074"):
        with xr.open_dataset(FORCING / "currents" / f"glorys_t5_{tile}.nc") as ds:
            parts.append(ds.sel(time=slice("2024-11-12", "2024-11-15")).mean("time").load())
    flow = xr.concat(parts, "latitude").fillna(0)
    u, v = field(flow["uo"], lons, lats), field(flow["vo"], lons, lats)

    lines = []
    while len(lines) < 320:
        x, y = rng.uniform(0, WIDTH), rng.uniform(0, HEIGHT)
        points, speeds = [], []
        for step_no in range(60):
            col, row = int(x), int(y)
            if not (0 <= col < WIDTH and 0 <= row < HEIGHT and sea[row, col]):
                break
            du, dv = u[row, col], v[row, col]
            speed = float(np.hypot(du, dv))
            if speed < 0.05:
                break
            if step_no % 3 == 0:
                points += [round(x), round(y)]
            speeds.append(speed)
            x, y = x + 7 * du / speed, y - 7 * dv / speed
        if len(points) >= 12:
            lines.append({"s": round(float(np.mean(speeds)), 2), "p": points})
    data = json.dumps({"w": WIDTH, "h": HEIGHT, "lines": lines}, separators=(",", ":"))
    (SITE / "data" / "flow.js").write_text(f"window.FLOW={data};\n", encoding="utf-8")


if __name__ == "__main__":
    main()
