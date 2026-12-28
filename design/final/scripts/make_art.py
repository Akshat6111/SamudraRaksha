"""Paint the hero backdrop from real Bay of Bengal depth and GLORYS currents (12-15 Nov 2024).

Run from the repo root: ml/.venv/Scripts/python design/final/scripts/make_art.py
"""

from pathlib import Path

import numpy as np
import xarray as xr
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
SITE = HERE.parent  # design/final, where the pages are
FORCING = HERE.parents[2] / "ml" / "data" / "forcing"
WEST, EAST, SOUTH, NORTH = 80.3, 92.8, 9.0, 17.6
WIDTH, HEIGHT = 2400, 1650
DEPTHS = [0, 30, 200, 1500, 2800, 4500]
COLOURS = [
    (150, 204, 196),
    (82, 166, 170),
    (31, 116, 140),
    (19, 80, 118),
    (14, 56, 98),
    (9, 36, 72),
]


def field(data: xr.DataArray, lons: np.ndarray, lats: np.ndarray) -> np.ndarray:
    """Bilinear sample of a grid on the picture's pixels."""
    return data.interp(longitude=lons, latitude=lats).values


def main() -> None:
    """Write art.jpg, art.webp and art-small.webp beside the pages."""
    rng = np.random.default_rng(7)
    lons = np.linspace(WEST, EAST, WIDTH)
    lats = np.linspace(NORTH, SOUTH, HEIGHT)
    with xr.open_dataset(FORCING / "static" / "deptho.nc") as ds:
        depth = ds["deptho"].load()
    sea = field(depth.notnull().astype(float), lons, lats) > 0.5
    deep = field(depth.fillna(0), lons, lats)
    parts = []
    for tile in ("y062", "y066", "y070", "y074"):
        with xr.open_dataset(FORCING / "currents" / f"glorys_t5_{tile}.nc") as ds:
            parts.append(ds.sel(time=slice("2024-11-12", "2024-11-15")).mean("time").load())
    flow = xr.concat(parts, "latitude").fillna(0)
    u, v = field(flow["uo"], lons, lats), field(flow["vo"], lons, lats)

    def noise(cells: int, size: tuple[int, int] = (WIDTH, HEIGHT)) -> np.ndarray:
        small = rng.random((cells * size[1] // size[0] + 1, cells)).astype(np.float32)
        return np.asarray(Image.fromarray(small).resize(size, Image.BICUBIC)) - 0.5

    wobble = deep * (1 + 0.35 * noise(40)) + 120 * noise(120)
    base = np.stack([np.interp(wobble, DEPTHS, [c[i] for c in COLOURS]) for i in range(3)], -1)
    base += (noise(24) * 16 + noise(300) * 7)[..., None]
    picture = Image.fromarray(base.clip(0, 255).astype(np.uint8)).filter(
        ImageFilter.GaussianBlur(3)
    )

    brush = ImageDraw.Draw(picture, "RGBA")
    tints = [(96, 186, 184), (150, 214, 204), (40, 130, 160), (214, 238, 228), (12, 50, 96)]
    for _ in range(11000):
        x, y = rng.uniform(0, WIDTH), rng.uniform(0, HEIGHT)
        path = [(x, y)]
        speed = 0.0
        for _ in range(int(rng.integers(12, 34))):
            col, row = int(x), int(y)
            if not (0 <= col < WIDTH and 0 <= row < HEIGHT and sea[row, col]):
                break
            du, dv = u[row, col], v[row, col]
            step = float(np.hypot(du, dv))
            if step < 0.02:
                break
            speed = max(speed, step)
            x, y = x + 7 * du / step, y - 7 * dv / step
            path.append((x, y))
        if len(path) < 6:
            continue
        strength = min(1.0, speed / 0.8)
        tint = tints[rng.choice(5, p=[0.3, 0.22, 0.22, 0.08, 0.18])]
        alpha = int(22 + 110 * strength * rng.uniform(0.4, 1))
        width = int(rng.integers(2, 6))
        brush.line(path, fill=(*tint, alpha // 2), width=width, joint="curve")
        brush.line(path[len(path) // 4 : -len(path) // 4], fill=(*tint, alpha), width=width + 2)
    picture = picture.filter(ImageFilter.GaussianBlur(0.8))

    land = np.array((52, 98, 98), np.float32) + (noise(30) * 26 + noise(420) * 12)[..., None]
    soft = Image.fromarray((~sea * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9))
    mask = soft.point(lambda a: 255 if a > 127 else 0).filter(ImageFilter.GaussianBlur(1.5))
    picture.paste(Image.fromarray(land.clip(0, 255).astype(np.uint8)), mask=mask)
    grain = np.asarray(picture, np.float32) + (rng.random((HEIGHT, WIDTH)) - 0.5)[..., None] * 9
    Image.fromarray(grain.clip(0, 255).astype(np.uint8)).save(SITE / "art.jpg", quality=84)
    final = Image.open(SITE / "art.jpg")
    final.save(SITE / "art.webp", quality=80, method=6)
    final.resize((900, 619), Image.LANCZOS).save(SITE / "art-small.webp", quality=80, method=6)


if __name__ == "__main__":
    main()
