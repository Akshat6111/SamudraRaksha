"""Drift boats: current plus leeway, instead of the wind push fitted on buoys.

Leeway is passed to ``drift.advect`` through its correction hook with the buoy wind fraction
set to zero, so boats and buoys are moved by the same integrator.
"""

import numpy as np

from sim.drift import HOURS, Correction, Forecast, advect
from sim.forcing import GridSampler
from sim.leeway import JIBE_PER_HOUR, BoatType, Coefficients, draw, jibes, velocity
from sim.noise import noise, with_noise

NO_WINDAGE = {"drogued": 0.0, "undrogued": 0.0}
ONE_HOUR = np.timedelta64(1, "h")


def leeway_correction(
    coefficients: Coefficients,
    start: np.ndarray,
    sign: np.ndarray | float = 0.0,
    base: Correction | None = None,
) -> Correction:
    """Leeway on top of ``base``.

    ``sign`` is (particles, hours) from ``leeway.jibes``, or one number for all of them.
    """
    start = np.asarray(start, dtype="datetime64[ns]")

    def correction(lat, lon, when, current, wind):  # noqa: ANN001, ANN202
        now = sign
        if np.ndim(sign) == 2:
            hour = ((when - start) / ONE_HOUR).astype(int)
            now = sign[np.arange(len(lat)), np.minimum(hour, sign.shape[1] - 1)]
        out = velocity(coefficients, wind, now)
        return out if base is None else out + base(lat, lon, when, current, wind)

    return correction


def boat_cloud(
    current: GridSampler,
    wind: GridSampler,
    lat0: np.ndarray,
    lon0: np.ndarray,
    t0: np.ndarray,
    kind: BoatType,
    sigma: float,
    tau_h: float,
    rng: np.random.Generator,
    hours: tuple[int, ...] = HOURS,
    base: Correction | None = None,
    jibe_per_hour: float = JIBE_PER_HOUR,
    spread: bool = True,
    release: np.ndarray | None = None,
) -> Forecast:
    """Particle positions of boats of one type; each particle is one row of ``lat0``.

    ``sigma`` and ``tau_h`` are the current and wind error noise (see ``ensemble``).
    ``release`` is when each boat starts to drift, if later than ``t0``.
    """
    n = len(lat0)
    start = np.asarray(t0, dtype="datetime64[ns]")
    coefficients = draw(kind, n, rng, spread)
    sign = jibes(n, max(hours), rng, jibe_per_hour)
    errors = noise(n, max(hours), sigma, tau_h, rng)
    correction = with_noise(leeway_correction(coefficients, start, sign, base), start, errors)
    return advect(
        current,
        wind,
        lat0,
        lon0,
        start,
        0.0,
        hours=hours,
        correction=correction,
        release=release,
    )
