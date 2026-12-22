"""The LightGBM correction models: one booster for east, one for north."""

from collections.abc import Sequence
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd
from features import build

PARTS = ("u", "v")
FIXED = {
    "objective": "regression",
    "learning_rate": 0.02,
    "feature_fraction": 0.8,
    "bagging_fraction": 0.8,
    "bagging_freq": 1,
    "lambda_l2": 1.0,
    "seed": 0,
    "deterministic": True,
    "force_row_wise": True,
    "num_threads": 6,
    "verbosity": -1,
}
MAX_ROUNDS = 3000
PATIENCE = 100


def matrix(names: tuple[str, ...], rows: pd.DataFrame) -> np.ndarray:
    """Features of sampled training rows, through the same ``build`` that drifting uses."""
    pair = lambda a, b: rows[[a, b]].to_numpy(dtype=float)  # noqa: E731
    has_track = "past_u" in rows
    return build(
        names,
        rows["lat"].to_numpy(),
        rows["lon"].to_numpy(),
        rows["time"].to_numpy(),
        pair("cur_u", "cur_v"),
        pair("wind_u", "wind_v"),
        rows["drogued"].to_numpy(),
        deep=pair("deep_u", "deep_v"),
        past=pair("past_u", "past_v") if has_track else None,
        fix_age_h=rows["fix_age_h"].to_numpy() if has_track else None,
        error=pair("err_u", "err_v") if has_track else None,
        stokes=pair("stokes_u", "stokes_v") if "stokes_u" in rows else None,
        shore=pair("coast_km", "depth_m") if "coast_km" in rows else None,
    )


def train(
    names: tuple[str, ...],
    fit: tuple[np.ndarray, np.ndarray],
    check: tuple[np.ndarray, np.ndarray],
    params: dict,
) -> tuple[list[lgb.Booster], float]:
    """Fit east and north with early stopping on ``check``.

    ``fit`` and ``check`` are (features, targets (n, 2)). Returns the boosters and the vector
    RMSE (m/s) on ``check``.
    """
    boosters, squared = [], 0.0
    for i in range(len(PARTS)):
        data = lgb.Dataset(fit[0], fit[1][:, i], feature_name=list(names))
        booster = lgb.train(
            FIXED | params,
            data,
            num_boost_round=MAX_ROUNDS,
            valid_sets=[data.create_valid(check[0], check[1][:, i])],
            callbacks=[lgb.early_stopping(PATIENCE, verbose=False)],
        )
        guess = booster.predict(check[0], num_iteration=booster.best_iteration)
        squared = squared + (guess - check[1][:, i]) ** 2
        best = booster.best_iteration
        boosters.append(lgb.Booster(model_str=booster.model_to_string(num_iteration=best)))
    return boosters, float(np.sqrt(squared.mean()))


def predict(boosters: Sequence[lgb.Booster], features: np.ndarray) -> np.ndarray:
    """Correction velocity (n, 2) in m/s."""
    return np.column_stack([b.predict(features) for b in boosters])


def save(boosters: Sequence[lgb.Booster], folder: Path, name: str) -> list[int]:
    """Write the two boosters as text files and return their sizes in bytes."""
    folder.mkdir(parents=True, exist_ok=True)
    sizes = []
    for part, booster in zip(PARTS, boosters, strict=True):
        path = folder / f"{name}_{part}.txt"
        path.write_text(booster.model_to_string(), encoding="utf-8", newline="\n")
        sizes.append(path.stat().st_size)
    return sizes


def load(folder: Path, name: str) -> list[lgb.Booster]:
    """Read the two boosters back."""
    return [
        lgb.Booster(model_str=(folder / f"{name}_{part}.txt").read_text(encoding="utf-8"))
        for part in PARTS
    ]
