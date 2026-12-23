"""Load and run the LightGBM correction models: one booster for east, one for north."""

from collections.abc import Sequence
from pathlib import Path

import lightgbm as lgb
import numpy as np

from sim.drift import Correction
from sim.features import build
from sim.forcing import GridSampler

PARTS = ("u", "v")
HOUR = np.timedelta64(1, "h")
_COLUMNS = 1 << 20


def load(folder: Path, name: str) -> list[lgb.Booster]:
    """Read the two boosters back."""
    return [
        lgb.Booster(model_str=(folder / f"{name}_{part}.txt").read_text(encoding="utf-8"))
        for part in PARTS
    ]


def predict(
    boosters: Sequence[lgb.Booster], features: np.ndarray, threads: int | None = None
) -> np.ndarray:
    """Correction velocity (n, 2) in m/s; ``threads`` caps LightGBM's (default: its own choice)."""
    options = {} if threads is None else {"num_threads": threads}
    return np.column_stack([b.predict(features, **options) for b in boosters])


def track_correction(
    boosters: Sequence[lgb.Booster],
    names: tuple[str, ...],
    inputs: np.ndarray,
    start: np.datetime64,
) -> Correction:
    """The with-track model for one boat: ``inputs`` is past_u, past_v, err_u, err_v."""
    start = np.datetime64(start, "ns")

    def correction(lat, lon, when, current, wind):  # noqa: ANN001, ANN202
        n = len(lat)
        features = build(
            names,
            lat,
            lon,
            when,
            current,
            wind,
            np.zeros(n, dtype=bool),  # a boat has no drogue
            past=np.broadcast_to(inputs[:2], (n, 2)),
            fix_age_h=(when - start) / np.timedelta64(1, "h"),
            error=np.broadcast_to(inputs[2:], (n, 2)),
        )
        return predict(boosters, features, threads=1)

    return correction


class GriddedCorrection:
    """``track_correction`` computed once an hour on a grid and interpolated to the particles.

    For one boat the model's answer depends only on place and time, so particles that are close
    together can share it. ``ml/07_engine_check.py`` measures what this changes. Only the grid
    points next to a particle are computed, and every path must be in the same hour.
    """

    def __init__(
        self,
        boosters: Sequence[lgb.Booster],
        names: tuple[str, ...],
        inputs: np.ndarray,
        start: np.datetime64,
        current: GridSampler,
        wind: GridSampler,
        spacing: float,
    ) -> None:
        self.start = np.datetime64(start, "ns")
        self.exact = track_correction(boosters, names, inputs, self.start)
        self.cubes = current, wind
        self.spacing = spacing
        self.hour = -1
        self.keys = np.empty(0, dtype=np.int64)
        self.values = np.empty((0, 2))

    def __call__(self, lat, lon, when, current, wind) -> np.ndarray:  # noqa: ANN001
        hour = int((when[0] - self.start) // HOUR)
        if hour != self.hour:
            self.hour, self.keys, self.values = hour, self.keys[:0], self.values[:0]
        y, x = lat / self.spacing, lon / self.spacing
        row, col = np.floor(y).astype(np.int64), np.floor(x).astype(np.int64)
        wy, wx = (y - row)[:, None], (x - col)[:, None]
        corners = np.stack([_key(row + i, col + j) for i in (0, 1) for j in (0, 1)])
        new = np.setdiff1d(corners, self.keys)
        if new.size:
            self._add(new)
        v00, v01, v10, v11 = self.values[np.searchsorted(self.keys, corners)]
        return (1 - wy) * ((1 - wx) * v00 + wx * v01) + wy * ((1 - wx) * v10 + wx * v11)

    def _add(self, keys: np.ndarray) -> None:
        row, col = np.divmod(keys, _COLUMNS)
        lat, lon = row * self.spacing, (col - _COLUMNS // 2) * self.spacing
        when = np.repeat(self.start + self.hour * HOUR + HOUR // 2, len(keys))
        uv = []
        for cube in self.cubes:
            got = cube.sample(
                np.clip(lat, cube.lats[0], cube.lats[-1]),
                np.clip(lon, cube.lons[0], cube.lons[-1]),
                when,
            )
            uv.append(np.column_stack([got[v] for v in cube.variables]))
        values = self.exact(lat, lon, when, *uv)
        order = np.argsort(np.concatenate([self.keys, keys]))
        self.keys = np.concatenate([self.keys, keys])[order]
        self.values = np.concatenate([self.values, values])[order]


def _key(row: np.ndarray, col: np.ndarray) -> np.ndarray:
    """One number per grid point; ``_add`` takes it apart again."""
    return row * _COLUMNS + col + _COLUMNS // 2
