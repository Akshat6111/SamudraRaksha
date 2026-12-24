"""Read current and wind grids at any position and time.

The interpolation and coast rules are written once, in ``GridSampler``. ``ml`` reads large
NetCDF tiles with them; the API holds small arrays in memory with ``ArrayCube``.
"""

from itertools import product
from pathlib import Path
from typing import Self

import numpy as np

HOUR_NS = 3_600_000_000_000
EDGE_TOLERANCE = 1e-6


class GridSampler:
    """Bilinear-in-space, linear-in-time sampling of variables on a regular grid.

    Land cells take the value of the nearest sea cell, so coastal points still get a number.
    A subclass sets ``variables``, ``step_ns``, ``times`` (ns), ``lats``, ``lons`` and an empty
    ``_nearest`` dict, and supplies ``_sea_mask`` and ``_gather``.
    """

    variables: tuple[str, ...]
    step_ns: int
    times: np.ndarray
    lats: np.ndarray
    lons: np.ndarray
    _nearest: dict[tuple[int, int], tuple[int, int]]

    def sample(self, lat: np.ndarray, lon: np.ndarray, time: np.ndarray) -> dict[str, np.ndarray]:
        """Return each variable at the points; raise if a point is outside the stored data."""
        lat, lon, time = np.broadcast_arrays(
            np.atleast_1d(np.asarray(lat, dtype=float)),
            np.atleast_1d(np.asarray(lon, dtype=float)),
            np.atleast_1d(np.asarray(time, dtype="datetime64[ns]")),
        )
        y0, y1, wy = _bracket_space(self.lats, lat, "latitude")
        x0, x1, wx = _bracket_space(self.lons, lon, "longitude")
        t0, t1, wt = self._bracket_time(time.astype("int64"))
        corners = []
        for (t, a), (y, b), (x, c) in product(
            ((t0, 1 - wt), (t1, wt)), ((y0, 1 - wy), (y1, wy)), ((x0, 1 - wx), (x1, wx))
        ):
            sy, sx = self._to_sea(y, x)
            corners.append((t, sy, sx, a * b * c))
        t = np.stack([c[0] for c in corners])
        y = np.stack([c[1] for c in corners])
        x = np.stack([c[2] for c in corners])
        weight = np.stack([c[3] for c in corners])
        values = self._gather(t, y, x)
        return {v: (values[v] * weight).sum(axis=0) for v in self.variables}

    def is_sea(self, lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
        """True where the nearest grid cell is sea."""
        sea = self._sea_mask()
        y0, y1, wy = _bracket_space(self.lats, np.atleast_1d(lat).astype(float), "latitude")
        x0, x1, wx = _bracket_space(self.lons, np.atleast_1d(lon).astype(float), "longitude")
        return sea[np.where(wy > 0.5, y1, y0), np.where(wx > 0.5, x1, x0)]

    def _sea_mask(self) -> np.ndarray:
        raise NotImplementedError

    def _gather(self, t: np.ndarray, y: np.ndarray, x: np.ndarray) -> dict[str, np.ndarray]:
        raise NotImplementedError

    def _bracket_time(self, time: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        last = len(self.times) - 1
        if ((time < self.times[0]) | (time > self.times[last])).any():
            raise ValueError("time outside the stored data")
        low = np.clip(np.searchsorted(self.times, time, side="right") - 1, 0, last)
        high = np.minimum(low + 1, last)
        weight = (time - self.times[low]) / self.step_ns
        # a point exactly on a stored time needs no neighbour, so a gap after it is fine
        gap = (self.times[high] - self.times[low] != self.step_ns) & (weight > 0)
        if gap.any():
            raise ValueError("time falls in a gap of the stored data")
        return low, np.where(weight > 0, high, low), weight

    def _to_sea(self, y: np.ndarray, x: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        sea = self._sea_mask()
        land = np.flatnonzero(~sea[y, x])
        if land.size == 0:
            return y, x
        y, x = y.copy(), x.copy()
        sea_y, sea_x = np.nonzero(sea)
        for i in land:
            key = (int(y[i]), int(x[i]))
            if key not in self._nearest:
                squash = np.cos(np.radians(self.lats[key[0]]))
                distance = (sea_y - key[0]) ** 2 + ((sea_x - key[1]) * squash) ** 2
                best = int(np.argmin(distance))
                self._nearest[key] = (int(sea_y[best]), int(sea_x[best]))
            y[i], x[i] = self._nearest[key]
        return y, x


class ArrayCube(GridSampler):
    """A grid held in memory as float32 arrays shaped (time, lat, lon)."""

    def __init__(
        self,
        times: np.ndarray,
        lats: np.ndarray,
        lons: np.ndarray,
        data: dict[str, np.ndarray],
        step_h: int,
    ) -> None:
        """``data`` maps variable names to arrays; land is NaN."""
        self.variables = tuple(data)
        self.step_ns = step_h * HOUR_NS
        self.times = np.asarray(times, dtype="datetime64[ns]").astype("int64")
        self.lats = np.asarray(lats, dtype=float)
        self.lons = np.asarray(lons, dtype=float)
        self.data = {name: np.asarray(a, dtype=np.float32) for name, a in data.items()}
        shape = (len(self.times), len(self.lats), len(self.lons))
        if any(a.shape != shape for a in self.data.values()):
            raise ValueError(f"every variable must be shaped {shape}")
        self._sea = np.logical_and.reduce([np.isfinite(a[0]) for a in self.data.values()])
        self._nearest = {}

    def _sea_mask(self) -> np.ndarray:
        return self._sea

    def _gather(self, t: np.ndarray, y: np.ndarray, x: np.ndarray) -> dict[str, np.ndarray]:
        return {name: a[t, y, x].astype(float) for name, a in self.data.items()}


class Forcing:
    """The current and wind that drive one drift.

    A forcing file is an ``.npz`` with, for ``cur`` and ``wind``: ``_time`` (ns since 1970, the
    moment each value stands for, so a daily mean is at midday), ``_lat``, ``_lon``, ``_u`` and
    ``_v`` (time, lat, lon; m/s towards east and north; NaN on land) and ``_step_h``. A forecast
    file also has ``made_at``, when it was downloaded.
    """

    source = "made-up"

    def __init__(
        self, current: GridSampler, wind: GridSampler, made_at: np.datetime64 | None = None
    ) -> None:
        self.current = current
        self.wind = wind
        self.made_at = made_at

    @classmethod
    def load(cls, path: Path) -> Self:
        """Read a forcing file."""
        with np.load(path, allow_pickle=False) as file:
            cubes = [
                ArrayCube(
                    file[f"{part}_time"].astype("datetime64[ns]"),
                    file[f"{part}_lat"],
                    file[f"{part}_lon"],
                    {"u": file[f"{part}_u"], "v": file[f"{part}_v"]},
                    int(file[f"{part}_step_h"]),
                )
                for part in ("cur", "wind")
            ]
            made_at = file["made_at"].astype("datetime64[ns]") if "made_at" in file else None
        return cls(*cubes, made_at=made_at)

    def save(self, path: Path) -> None:
        """Write a forcing file; only for grids held in memory."""
        out = {}
        for part, cube in (("cur", self.current), ("wind", self.wind)):
            if not isinstance(cube, ArrayCube):
                raise TypeError("only in-memory grids can be saved")
            u, v = (cube.data[name] for name in cube.variables)
            out |= {
                f"{part}_time": cube.times,
                f"{part}_lat": cube.lats,
                f"{part}_lon": cube.lons,
                f"{part}_u": u,
                f"{part}_v": v,
                f"{part}_step_h": cube.step_ns // HOUR_NS,
            }
        if self.made_at is not None:
            out["made_at"] = np.datetime64(self.made_at, "ns").astype("int64")
        np.savez_compressed(path, **out)

    def require(self, start: np.datetime64, end: np.datetime64) -> None:
        """Raise ``ForcingError`` unless both grids cover ``start`` to ``end``."""
        low, high = (np.datetime64(t, "ns").astype("int64") for t in (start, end))
        for name, cube in (("current", self.current), ("wind", self.wind)):
            if low < cube.times[0] or high > cube.times[-1]:
                first, last = cube.times[[0, -1]].astype("datetime64[ns]").astype("datetime64[h]")
                raise ForcingError(
                    f"{self.source} {name} covers {first} to {last} UTC, but the drift needs "
                    f"{np.datetime64(start, 'h')} to {np.datetime64(end, 'h')}"
                )


class HistoricalForcing(Forcing):
    """Past currents and wind, for replays."""

    source = "historical"


class ForecastForcing(Forcing):
    """Recent and forecast currents and wind, for live cases."""

    source = "forecast"


class ForcingError(ValueError):
    """The stored forcing does not cover the drift."""


def _bracket_space(
    axis: np.ndarray, values: np.ndarray, name: str
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Return the indices either side of each value and the weight of the upper one."""
    last = len(axis) - 1
    position = np.interp(values, axis, np.arange(len(axis)))
    if ((values < axis[0] - 1e-4) | (values > axis[last] + 1e-4)).any():
        raise ValueError(f"{name} outside the stored data")
    low = np.floor(position + EDGE_TOLERANCE).astype(int)
    weight = np.clip(position - low, 0, 1)
    weight[weight < 1e-3] = 0  # float32 coordinates: treat as exactly on the grid point
    high = np.where(weight > 0, np.minimum(low + 1, last), low)
    return low, high, weight
