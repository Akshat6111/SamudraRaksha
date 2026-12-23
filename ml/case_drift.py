"""Drift forecast cases with a correction, one month of forcing at a time."""

from collections.abc import Callable

import lightgbm as lgb
import numpy as np
import pandas as pd
from buoys import distance_km
from forcing import Cube, months, windows
from geography import Shore
from sim.correction import predict
from sim.drift import HOURS, Correction, advect
from sim.features import build

# (the month's cases, its 15 m current) -> the correction for exactly those cases, in order
Factory = Callable[[pd.DataFrame, Cube], Correction]


def model_correction(
    boosters: list[lgb.Booster],
    names: tuple[str, ...],
    stokes: Cube | None = None,
    shore: Shore | None = None,
) -> Factory:
    """The correction of a trained model, fed what is known at each step of a drift."""

    def for_cases(cases: pd.DataFrame, deep: Cube) -> Correction:
        drogued = cases["drogued"].to_numpy()
        start = cases["t0"].to_numpy().astype("datetime64[ns]")
        past = cases[["past_u", "past_v"]].to_numpy(dtype=float)
        error = cases[["err_u", "err_v"]].to_numpy(dtype=float)
        waves = None
        if "stokes_u" in names:
            end = cases["t0"].max() + pd.Timedelta(hours=max(HOURS))
            waves = stokes.window(cases["t0"].min(), end)

        def correction(lat, lon, when, current, wind):  # noqa: ANN001, ANN202
            deep_uv = None
            if "deep_u" in names:
                deep_uv = _sample(deep, lat, lon, when)
            age = (when - start) / np.timedelta64(1, "h")
            features = build(
                names, lat, lon, when, current, wind, drogued, deep_uv, past, age, error,
                None if waves is None else _sample(waves, lat, lon, when),
                shore.sample(lat, lon) if "coast_km" in names else None,
            )  # fmt: skip
            return predict(boosters, features)

        return correction

    return for_cases


def deep_correction(windage: dict, deep_windage: float) -> Factory:
    """Baseline 3c: drogued buoys follow the 15 m current with their own wind fraction."""

    def for_cases(cases: pd.DataFrame, deep: Cube) -> Correction:
        drogued = cases["drogued"].to_numpy()[:, None]

        def correction(lat, lon, when, current, wind):  # noqa: ANN001, ANN202
            extra = _sample(deep, lat, lon, when) - current
            extra += (deep_windage - windage["drogued"]) * wind
            return np.where(drogued, extra, 0.0)

        return correction

    return for_cases


def drift_errors(
    current: Cube,
    wind: Cube,
    deep: Cube,
    cases: pd.DataFrame,
    windage: dict,
    factory: Factory | None,
    name: str,
) -> pd.DataFrame:
    """Error (km) of each case at every horizon, as columns ``{name}_{hour}``."""
    out = []
    for part in months(cases, "t0"):
        start, end = part["t0"].min(), part["t0"].max() + pd.Timedelta(hours=max(HOURS))
        near_current, near_wind = windows(current, wind, start, end)
        near_deep = deep.window(start, end)
        got = advect(
            near_current,
            near_wind,
            part["lat0"].to_numpy(),
            part["lon0"].to_numpy(),
            part["t0"].to_numpy(),
            np.where(part["drogued"], windage["drogued"], windage["undrogued"]),
            correction=None if factory is None else factory(part, near_deep),
        )
        errors = pd.DataFrame(index=part.index)
        for h, (lat, lon) in got.positions.items():
            truth = part[f"lat{h}"].to_numpy(), part[f"lon{h}"].to_numpy()
            errors[f"{name}_{h}"] = distance_km(lat, lon, *truth)
        out.append(errors)
    return pd.concat(out).sort_index()


def _sample(cube: Cube, lat: np.ndarray, lon: np.ndarray, when: np.ndarray) -> np.ndarray:
    """(n, 2) values, holding the edge value outside the stored box as ``advect`` does."""
    y = np.clip(lat, cube.lats[0], cube.lats[-1])
    x = np.clip(lon, cube.lons[0], cube.lons[-1])
    got = cube.sample(y, x, when)
    return np.column_stack([got[v] for v in cube.variables])
