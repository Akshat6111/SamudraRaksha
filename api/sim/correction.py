"""Load and run the LightGBM correction models: one booster for east, one for north."""

from collections.abc import Sequence
from pathlib import Path

import lightgbm as lgb
import numpy as np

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
