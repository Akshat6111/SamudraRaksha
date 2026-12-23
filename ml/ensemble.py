"""Spread particles around the corrected drift, and fit how much spread is honest.

Each particle gets its own slowly changing velocity error. ``sigma`` is its strength in m/s
(per component) and ``tau_h`` how long it remembers itself; 0 is a plain random walk. Both are
fitted on the validation years so that the 90% ellipse holds the buoy about 90% of the time.
"""

import numpy as np
import pandas as pd
from drift import HOURS, Correction, advect
from forcing import Cube, months, windows

CHI2 = {50: 2 * np.log(2), 90: 2 * np.log(10)}  # squared Mahalanobis radius in two dimensions
TAUS_H = (0, 3, 6, 12, 24, 48, 96)
SIGMAS = np.arange(0.01, 0.401, 0.002)
STEP_S = 3600.0
PARTICLES = 200
M_PER_DEG = 111_195.0


def step_variance(sigma: float, tau_h: float, hours: int) -> float:
    """Variance (km², per component) of a particle's displacement after ``hours`` hourly steps."""
    a = np.exp(-1 / tau_h) if tau_h else 0.0
    lag = np.arange(1, hours)
    total = hours + 2 * ((hours - lag) * a**lag).sum()
    return float((sigma * STEP_S / 1000) ** 2 * total)


def noise(n: int, steps: int, sigma: float, tau_h: float, rng: np.random.Generator) -> np.ndarray:
    """Velocity errors (n, steps, 2) in m/s, stationary with the given strength and memory."""
    a = np.exp(-1 / tau_h) if tau_h else 0.0
    out = rng.standard_normal((n, steps, 2)).astype(np.float32) * sigma
    for k in range(1, steps):
        out[:, k] = a * out[:, k - 1] + np.sqrt(1 - a**2) * out[:, k]
    return out


def fit_noise(error_km: dict[int, np.ndarray]) -> dict:
    """Best ``sigma`` and ``tau_h`` from single-path errors, treating the spread as circular.

    Chosen to bring 90% coverage as close to 90% as possible at every horizon.
    """
    squared = {h: np.sort(np.asarray(e) ** 2) for h, e in error_km.items()}
    by_tau = {}
    for tau in TAUS_H:
        unit = {h: step_variance(1.0, tau, h) for h in squared}
        tries = []
        for sigma in SIGMAS:
            covered = {
                h: np.searchsorted(e, CHI2[90] * unit[h] * sigma**2, side="right") / len(e)
                for h, e in squared.items()
            }
            miss = sum((c - 0.9) ** 2 for c in covered.values())
            tries.append(
                (float(miss), float(sigma), {str(h): float(c) for h, c in covered.items()})
            )
        miss, sigma, covered = min(tries)
        by_tau[tau] = {"sigma": round(sigma, 3), "miss": miss, "coverage90": covered}
    tau = min(by_tau, key=lambda t: by_tau[t]["miss"])
    return {"tau_h": tau, "sigma": by_tau[tau]["sigma"], "by_tau": by_tau}


def with_noise(base: Correction | None, start: np.ndarray, errors: np.ndarray) -> Correction:
    """``base`` plus each particle's own velocity error for the hour it is in."""
    start = start.astype("datetime64[ns]")

    def correction(lat, lon, when, current, wind):  # noqa: ANN001, ANN202
        hour = ((when - start) / np.timedelta64(1, "h")).astype(int)
        extra = errors[np.arange(len(lat)), hour]
        return extra if base is None else extra + base(lat, lon, when, current, wind)

    return correction


def ellipse(
    lat: np.ndarray, lon: np.ndarray, truth_lat: np.ndarray, truth_lon: np.ndarray
) -> tuple[np.ndarray, np.ndarray]:
    """For clouds (cases, particles): the truth's squared Mahalanobis distance and area scale.

    The area (km²) of the ellipse holding ``p`` percent is ``pi * CHI2[p] * scale``.
    """
    middle = lat.mean(axis=1, keepdims=True)
    east_scale = M_PER_DEG * np.cos(np.radians(middle)) / 1000
    x = (lon - lon.mean(axis=1, keepdims=True)) * east_scale
    y = (lat - middle) * M_PER_DEG / 1000
    n = lat.shape[1] - 1
    xx, yy, xy = (x * x).sum(axis=1) / n, (y * y).sum(axis=1) / n, (x * y).sum(axis=1) / n
    det = np.maximum(xx * yy - xy**2, 1e-12)
    dx = (truth_lon - lon.mean(axis=1)) * east_scale[:, 0]
    dy = (truth_lat - middle[:, 0]) * M_PER_DEG / 1000
    distance = (yy * dx**2 - 2 * xy * dx * dy + xx * dy**2) / det
    return distance, np.sqrt(det)


def particle_scores(
    cubes: tuple[Cube, Cube, Cube],
    cases: pd.DataFrame,
    windage: dict,
    factory,  # noqa: ANN001  (case_drift.Factory)
    sigma: float,
    tau_h: float,
    particles: int = PARTICLES,
    seed: int = 0,
) -> pd.DataFrame:
    """Per case: ``in50_{h}``, ``in90_{h}``, ``area50_{h}`` and ``area90_{h}`` of real particles."""
    current, wind, deep = cubes
    rng = np.random.default_rng(seed)
    out = []
    for part in months(cases, "t0"):
        start, end = part["t0"].min(), part["t0"].max() + pd.Timedelta(hours=max(HOURS))
        cloud = part.loc[part.index.repeat(particles)]
        base = None if factory is None else factory(cloud, deep.window(start, end))
        errors = noise(len(cloud), max(HOURS), sigma, tau_h, rng)
        got = advect(
            *windows(current, wind, start, end),
            cloud["lat0"].to_numpy(),
            cloud["lon0"].to_numpy(),
            cloud["t0"].to_numpy(),
            np.where(cloud["drogued"], windage["drogued"], windage["undrogued"]),
            correction=with_noise(base, cloud["t0"].to_numpy(), errors),
        )
        scores = pd.DataFrame(index=part.index)
        for h, (lat, lon) in got.positions.items():
            distance, scale = ellipse(
                lat.reshape(len(part), particles),
                lon.reshape(len(part), particles),
                part[f"lat{h}"].to_numpy(),
                part[f"lon{h}"].to_numpy(),
            )
            for p, chi2 in CHI2.items():
                scores[f"in{p}_{h}"] = distance <= chi2
                scores[f"area{p}_{h}"] = np.pi * chi2 * scale
        out.append(scores)
    return pd.concat(out).sort_index()


def calibrate(
    cubes: tuple[Cube, Cube, Cube],
    sample: pd.DataFrame,
    windage: dict,
    factory,  # noqa: ANN001  (case_drift.Factory)
    fitted: dict,
) -> tuple[float, pd.DataFrame]:
    """``sigma`` checked with real particles, and their scores.

    Particles also spread with the flow, so ``sigma`` from single paths is rescaled once if
    their 90% coverage is more than 2 points off.
    """
    sigma, tau = fitted["sigma"], fitted["tau_h"]
    scores = particle_scores(cubes, sample, windage, factory, sigma, tau)
    covered = np.mean([scores[f"in90_{h}"].mean() for h in HOURS])
    print(f"tau {tau} h, sigma {sigma}: particle 90% coverage {covered:.3f}", flush=True)
    if abs(covered - 0.9) > 0.02:
        radius = np.array([np.log(1 - scores[f"in90_{h}"].mean().clip(0.01, 0.99)) for h in HOURS])
        sigma = round(float(sigma * np.sqrt(np.log(0.1) / radius.mean())), 3)
        scores = particle_scores(cubes, sample, windage, factory, sigma, tau)
        covered = np.mean([scores[f"in90_{h}"].mean() for h in HOURS])
        print(f"rescaled sigma {sigma}: 90% coverage {covered:.3f}", flush=True)
    return sigma, scores
