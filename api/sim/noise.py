"""Each particle's own slowly changing velocity error.

``sigma`` is its strength in m/s (per component) and ``tau_h`` how long it remembers itself;
0 is a plain random walk. ``ml/ensemble.py`` fits both on the validation years.
"""

import numpy as np

from sim.drift import Correction


def noise(n: int, steps: int, sigma: float, tau_h: float, rng: np.random.Generator) -> np.ndarray:
    """Velocity errors (n, steps, 2) in m/s, stationary with the given strength and memory."""
    a = np.exp(-1 / tau_h) if tau_h else 0.0
    out = rng.standard_normal((n, steps, 2)).astype(np.float32) * sigma
    for k in range(1, steps):
        out[:, k] = a * out[:, k - 1] + np.sqrt(1 - a**2) * out[:, k]
    return out


def with_noise(base: Correction | None, start: np.ndarray, errors: np.ndarray) -> Correction:
    """``base`` plus each particle's own velocity error for the hour it is in."""
    start = start.astype("datetime64[ns]")

    def correction(lat, lon, when, current, wind):  # noqa: ANN001, ANN202
        hour = ((when - start) / np.timedelta64(1, "h")).astype(int)
        extra = errors[np.arange(len(lat)), hour]
        return extra if base is None else extra + base(lat, lon, when, current, wind)

    return correction
