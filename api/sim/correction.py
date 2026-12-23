"""Load and run the LightGBM correction models: one booster for east, one for north."""

from collections.abc import Sequence
from pathlib import Path

import lightgbm as lgb
import numpy as np

from sim.drift import Correction
from sim.features import build

PARTS = ("u", "v")


def load(folder: Path, name: str) -> list[lgb.Booster]:
    """Read the two boosters back."""
    return [
        lgb.Booster(model_str=(folder / f"{name}_{part}.txt").read_text(encoding="utf-8"))
        for part in PARTS
    ]


def predict(boosters: Sequence[lgb.Booster], features: np.ndarray) -> np.ndarray:
    """Correction velocity (n, 2) in m/s."""
    return np.column_stack([b.predict(features) for b in boosters])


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
        return predict(boosters, features)

    return correction
