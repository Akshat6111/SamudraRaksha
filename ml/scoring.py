"""Scores for drift forecasts, with intervals from resampling whole buoys.

Cases from one buoy overlap and share its behaviour, so the buoy is the unit that is resampled.
"""

from collections.abc import Iterable, Iterator, Sequence

import numpy as np
import pandas as pd

DRAWS = 2000
SEED = 0
QUANTILES = (0.5, 0.9)


def area_km2(error_km: np.ndarray) -> np.ndarray:
    """Area of the circle searched outward from the forecast until the buoy is reached."""
    return np.pi * np.asarray(error_km) ** 2


def buoy_draws(buoy: np.ndarray, draws: int = DRAWS, seed: int = SEED) -> Iterator[np.ndarray]:
    """Row indices of each resample, drawing as many buoys as there are, with replacement.

    Yielded one at a time: thousands of resamples would not fit in memory together.
    """
    _, group = np.unique(buoy, return_inverse=True)
    rows = [np.flatnonzero(group == g) for g in range(group.max() + 1)]
    picks = np.random.default_rng(seed).integers(0, len(rows), (draws, len(rows)))
    for pick in picks:
        yield np.concatenate([rows[g] for g in pick])


def area_quantiles(
    error_km: np.ndarray, draws: Iterable[np.ndarray]
) -> tuple[np.ndarray, np.ndarray]:
    """Area quantiles of each column of ``error_km`` (cases x methods).

    Returns the values on all cases, shaped (quantiles, methods), and on every resample, shaped
    (draws, quantiles, methods). Columns share the resamples, so their differences are paired.
    """
    area = area_km2(error_km)
    if not np.isfinite(area).all():
        raise ValueError("every method needs a value for every case")
    point = np.quantile(area, QUANTILES, axis=0)
    resampled = np.stack([np.quantile(area[rows], QUANTILES, axis=0) for rows in draws])
    return point, resampled


def interval(samples: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """95% percentile interval along the first axis."""
    low, high = np.percentile(samples, [2.5, 97.5], axis=0)
    return low, high


def ratio_interval(
    buoy: np.ndarray, top: np.ndarray, bottom: np.ndarray, draws: int = DRAWS, seed: int = SEED
) -> tuple[float, float]:
    """95% interval of sum(top) / sum(bottom), resampling buoys."""
    _, group = np.unique(buoy, return_inverse=True)
    sums = np.stack([np.bincount(group, weights=v) for v in (top, bottom)], axis=1)
    picks = np.random.default_rng(seed).integers(0, len(sums), (draws, len(sums)))
    totals = sums[picks].sum(axis=1)
    low, high = interval(totals[:, 0] / totals[:, 1])
    return float(low), float(high)


def score(
    errors: pd.DataFrame,
    methods: Sequence[str],
    hours: Sequence[int],
    references: Sequence[str],
) -> dict:
    """Median error and area of each method, and paired median-area differences.

    ``errors`` has one row per case, a buoy ``id`` and a ``{method}_{hour}`` column in km.
    """
    columns = [f"{m}_{h}" for m in methods for h in hours]
    values = errors[columns].to_numpy()
    point, resampled = area_quantiles(values, buoy_draws(errors["id"].to_numpy()))
    low, high = interval(resampled)

    def triple(q: int, i: int, scale=lambda x: x) -> list[float]:
        return [float(scale(v)) for v in (point[q, i], low[q, i], high[q, i])]

    def radius(area: float) -> float:
        return np.sqrt(area / np.pi)

    out = {"cases": len(errors), "buoys": int(errors["id"].nunique()), "methods": {}}
    for m in methods:
        out["methods"][m] = {
            str(h): {
                "error_km": triple(0, columns.index(f"{m}_{h}"), radius),
                "area_km2": triple(0, columns.index(f"{m}_{h}")),
                "area90_km2": triple(1, columns.index(f"{m}_{h}")),
            }
            for h in hours
        }
    out["differences"] = {}
    for reference in references:
        out["differences"][reference] = {}
        for m in methods:
            if m == reference:
                continue
            by_hour = {}
            for h in hours:
                i, j = columns.index(f"{m}_{h}"), columns.index(f"{reference}_{h}")
                low_d, high_d = interval(resampled[:, 0, i] - resampled[:, 0, j])
                by_hour[str(h)] = [float(point[0, i] - point[0, j]), float(low_d), float(high_d)]
            out["differences"][reference][m] = by_hour
    return out
