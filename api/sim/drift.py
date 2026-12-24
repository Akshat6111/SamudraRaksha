"""Single-path drift forecasts used as baselines: water plus wind, and persistence."""

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from sim.forcing import GridSampler
from sim.geo import EARTH_RADIUS_M

PAST_H = 24
HOURS = (24, 48, 72)
# (lat, lon, time, current (n, 2), wind (n, 2)) -> extra velocity (n, 2), east and north in m/s
Correction = Callable[[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray], np.ndarray]


@dataclass
class Forecast:
    """Predicted positions at each horizon, and which paths needed an edge rule."""

    positions: dict[int, tuple[np.ndarray, np.ndarray]]  # hour -> (lat, lon)
    left_box: np.ndarray  # sampled outside the stored forcing, so the edge value was used
    touched_land: np.ndarray  # passed over a land cell; there is no beaching rule


def advect(
    current: GridSampler,
    wind: GridSampler,
    lat0: np.ndarray,
    lon0: np.ndarray,
    t0: np.ndarray,
    windage: np.ndarray | float,
    hours: tuple[int, ...] = HOURS,
    step_min: int = 60,
    correction: Correction | None = None,
    release: np.ndarray | None = None,
) -> Forecast:
    """Move each start with current, ``windage`` x wind and ``correction``, by midpoint steps.

    With ``release`` (one time per start) a particle stays where it is until that time.
    """
    lat = np.array(lat0, dtype=float)
    lon = np.array(lon0, dtype=float)
    start = np.asarray(t0, dtype="datetime64[ns]")
    windage = np.broadcast_to(np.asarray(windage, dtype=float), lat.shape)
    left_box = np.zeros(lat.shape, dtype=bool)
    touched_land = np.zeros(lat.shape, dtype=bool)
    step = np.timedelta64(step_min, "m")
    seconds = step_min * 60.0

    def velocity(at_lat: np.ndarray, at_lon: np.ndarray, when: np.ndarray) -> list[np.ndarray]:
        parts = []
        for cube in (current, wind):
            y = np.clip(at_lat, cube.lats[0], cube.lats[-1])
            x = np.clip(at_lon, cube.lons[0], cube.lons[-1])
            left_box[(y != at_lat) | (x != at_lon)] = True
            got = cube.sample(y, x, when)
            parts.append([got[name] for name in cube.variables])
        (cu, cv), (wu, wv) = parts
        east, north = cu + windage * wu, cv + windage * wv
        if correction is not None:
            current_uv, wind_uv = np.column_stack([cu, cv]), np.column_stack([wu, wv])
            extra = correction(at_lat, at_lon, when, current_uv, wind_uv)
            east, north = east + extra[:, 0], north + extra[:, 1]
        return [east, north]

    positions = {}
    for k in range(1, max(hours) * 60 // step_min + 1):
        now = start + (k - 1) * step
        moving = 1.0 if release is None else (now >= release)
        east, north = velocity(lat, lon, now)
        mid_lat, mid_lon = _move(lat, lon, east * moving, north * moving, seconds / 2)
        east, north = velocity(mid_lat, mid_lon, now + step // 2)
        lat, lon = _move(lat, lon, east * moving, north * moving, seconds)
        y = np.clip(lat, current.lats[0], current.lats[-1])
        x = np.clip(lon, current.lons[0], current.lons[-1])
        touched_land |= ~current.is_sea(y, x)
        if k * step_min % 60 == 0 and k * step_min // 60 in hours:
            positions[k * step_min // 60] = (lat.copy(), lon.copy())
    return Forecast(positions, left_box, touched_land)


def persist(
    lat0: np.ndarray,
    lon0: np.ndarray,
    lat_past: np.ndarray,
    lon_past: np.ndarray,
    hours: tuple[int, ...] = HOURS,
) -> dict[int, tuple[np.ndarray, np.ndarray]]:
    """Keep moving as in the last ``PAST_H`` hours; NaN where there is no past position."""
    lat0, lon0 = np.asarray(lat0, dtype=float), np.asarray(lon0, dtype=float)
    north, east = lat0 - lat_past, lon0 - lon_past
    return {h: (lat0 + north * h / PAST_H, lon0 + east * h / PAST_H) for h in hours}


def _move(
    lat: np.ndarray, lon: np.ndarray, east: np.ndarray, north: np.ndarray, seconds: float
) -> tuple[np.ndarray, np.ndarray]:
    """Positions after moving at (east, north) m/s for ``seconds``."""
    new_lat = lat + np.degrees(north * seconds / EARTH_RADIUS_M)
    middle = np.radians((lat + new_lat) / 2)
    return new_lat, lon + np.degrees(east * seconds / (EARTH_RADIUS_M * np.cos(middle)))
