"""Sample stored current and wind cubes at any position and time.

A cube is a set of NetCDF tiles (time, lat, lon) that share one regular lat/lon grid. Tiles are
read only when a requested point needs them, so memory stays small.
"""

import copy
from collections import OrderedDict
from collections.abc import Iterator, Sequence
from itertools import product
from pathlib import Path

import numpy as np
import pandas as pd
import xarray as xr

HOUR_NS = 3_600_000_000_000
# GLORYS labels a daily mean with its date at 00:00; the mean is representative of midday.
GLORYS_OFFSET_H = 12
EDGE_TOLERANCE = 1e-6


class Cube:
    """Bilinear-in-space, linear-in-time reader over a set of tiles.

    Land cells take the value of the nearest sea cell, so coastal points still get a number.
    """

    def __init__(
        self,
        paths: Sequence[Path],
        variables: tuple[str, ...],
        step_h: int,
        offset_h: int = 0,
        cache_size: int = 2,
    ) -> None:
        """Index the tiles by their coordinates without loading any values."""
        if not paths:
            raise FileNotFoundError("no forcing tiles to read")
        self.variables = variables
        self.step_ns = step_h * HOUR_NS
        self.cache_size = cache_size
        coords = []
        for path in sorted(paths):
            with xr.open_dataset(path, engine="h5netcdf") as ds:
                times = ds["time"].values.astype("datetime64[ns]").astype("int64")
                times = times + offset_h * HOUR_NS
                coords.append((path, times, ds["latitude"].values, ds["longitude"].values))
        self.times = np.unique(np.concatenate([c[1] for c in coords]))
        self.lats = _axis(np.concatenate([c[2] for c in coords]))
        self.lons = _axis(np.concatenate([c[3] for c in coords]))
        self.tiles = [
            (
                path,
                int(np.searchsorted(self.times, t[0])),
                _index(self.lats, la[0]),
                _index(self.lons, lo[0]),
                (len(t), len(la), len(lo)),
                0,  # first time step of the file that is used
            )
            for path, t, la, lo in coords
        ]
        self._cache: OrderedDict[Path, dict[str, np.ndarray]] = OrderedDict()
        self._sea: np.ndarray | None = None
        self._nearest: dict[tuple[int, int], tuple[int, int]] = {}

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

    def window(self, start: np.datetime64, end: np.datetime64) -> "Cube":
        """A cube limited to the steps needed between ``start`` and ``end``, kept in memory.

        Only that slice of each tile is read, so repeated sampling stays small and fast.
        """
        self._sea_mask()  # taken from the full cube, so every window treats land the same way
        low_ns, high_ns = (np.datetime64(t, "ns").astype("int64") for t in (start, end))
        low = max(int(np.searchsorted(self.times, low_ns, side="right")) - 1, 0)
        high = int(np.searchsorted(self.times, high_ns, side="left")) + 1
        out = copy.copy(self)
        out.times = self.times[low:high]
        out.tiles = []
        for path, first, y, x, (nt, ny, nx), skip in self.tiles:
            a, b = max(first, low), min(first + nt, high)
            if a < b:
                out.tiles.append((path, a - low, y, x, (b - a, ny, nx), skip + a - first))
        out.cache_size = len(out.tiles)
        out._cache = OrderedDict()
        return out

    def is_sea(self, lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
        """True where the nearest grid cell is sea."""
        sea = self._sea_mask()
        y0, y1, wy = _bracket_space(self.lats, np.atleast_1d(lat).astype(float), "latitude")
        x0, x1, wx = _bracket_space(self.lons, np.atleast_1d(lon).astype(float), "longitude")
        return sea[np.where(wy > 0.5, y1, y0), np.where(wx > 0.5, x1, x0)]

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

    def _sea_mask(self) -> np.ndarray:
        if self._sea is None:
            sea = np.zeros((len(self.lats), len(self.lons)), dtype=bool)
            first = min(t[1] for t in self.tiles)
            for path, start, y, x, (_, ny, nx), _ in self.tiles:
                if start != first:
                    continue
                with xr.open_dataset(path, engine="h5netcdf") as ds:
                    ok = np.logical_and.reduce(
                        [np.isfinite(ds[v].isel(time=0).values) for v in self.variables]
                    )
                sea[y : y + ny, x : x + nx] = ok
            self._sea = sea
        return self._sea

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

    def _load(self, path: Path, skip: int, steps: int) -> dict[str, np.ndarray]:
        if path not in self._cache:
            while len(self._cache) >= self.cache_size:
                self._cache.popitem(last=False)
            with xr.open_dataset(path, engine="h5netcdf") as ds:
                part = ds.isel(time=slice(skip, skip + steps))
                self._cache[path] = {
                    v: part[v].transpose("time", "latitude", "longitude").values
                    for v in self.variables
                }
        self._cache.move_to_end(path)
        return self._cache[path]

    def _gather(self, t: np.ndarray, y: np.ndarray, x: np.ndarray) -> dict[str, np.ndarray]:
        out = {v: np.full(t.shape, np.nan) for v in self.variables}
        found = np.zeros(t.shape, dtype=bool)
        for path, t0, y0, x0, (nt, ny, nx), skip in self.tiles:
            mine = (t >= t0) & (t < t0 + nt) & (y >= y0) & (y < y0 + ny)
            mine &= (x >= x0) & (x < x0 + nx) & ~found
            if not mine.any():
                continue
            data = self._load(path, skip, nt)
            for v in self.variables:
                out[v][mine] = data[v][t[mine] - t0, y[mine] - y0, x[mine] - x0]
            found |= mine
        if not found.all():
            raise ValueError("a tile needed for these points is missing")
        return out


def months(rows: pd.DataFrame, time: str) -> Iterator[pd.DataFrame]:
    """Rows one calendar month at a time, so only that month of forcing is in memory."""
    for _, part in rows.groupby(rows[time].dt.to_period("M"), sort=True):
        yield part


def windows(current: Cube, wind: Cube, start: pd.Timestamp, end: pd.Timestamp) -> tuple[Cube, Cube]:
    """Both cubes cut to one period."""
    return current.window(start, end), wind.window(start, end)


def _axis(values: np.ndarray) -> np.ndarray:
    """Join tile coordinates into one regular axis."""
    axis = np.unique(np.round(values.astype(float), 4))
    step = np.diff(axis)
    if len(step) and not np.allclose(step, step.min(), rtol=0, atol=2e-4):
        raise ValueError("tiles do not form a regular grid (is one missing?)")
    return axis


def _index(axis: np.ndarray, value: float) -> int:
    return int(np.argmin(np.abs(axis - value)))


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
