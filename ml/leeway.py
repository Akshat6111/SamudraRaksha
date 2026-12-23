"""Wind push on a drifting boat (leeway), from the US Coast Guard table shipped with OpenDrift.

The table gives, for each object type, the push downwind and to either side of the wind as
``slope`` (% of wind speed), ``offset`` (cm/s) and a standard deviation (cm/s). Each particle
draws its own coefficients as OpenDrift does: ``(slope + eps / 20) * W + offset + eps / 2``.
Nobody knows in advance which side a boat will drift to, so half the particles take each side.
"""

from dataclasses import dataclass
from pathlib import Path

import numpy as np

TABLE = Path(__file__).parent / "OBJECTPROP.DAT"
FISHING = "FISHING-VESSEL-1"
BOAT_TYPES = (FISHING, "SKIFF-1", "SKIFF-3")
JIBE_PER_HOUR = 0.04  # OpenDrift's default chance of switching side in one hour
CM = 0.01  # the table is in % of wind and cm/s; velocities here are m/s


@dataclass(frozen=True)
class BoatType:
    """One row of the table. Each part is (slope %, offset cm/s, std cm/s)."""

    name: str
    description: str
    downwind: tuple[float, float, float]
    right: tuple[float, float, float]
    left: tuple[float, float, float]


@dataclass
class Coefficients:
    """Each particle's own leeway: fraction of wind speed, plus a constant in m/s.

    The crosswind part is positive to the right of downwind and negative to the left.
    """

    down_slope: np.ndarray
    down_offset: np.ndarray
    cross_slope: np.ndarray
    cross_offset: np.ndarray


def boat_type(name: str = FISHING, path: Path = TABLE) -> BoatType:
    """Read one row of the table; raises ``KeyError`` if it is not there."""
    lines = path.read_text(encoding="utf-8").splitlines()
    for i in range(0, len(lines) - 2, 3):
        if not lines[i].strip():
            break
        if lines[i].split()[0] == name:
            v = [float(x) for x in lines[i + 2].split()]
            parts = tuple(v[0:3]), tuple(v[3:6]), tuple(v[6:9])
            return BoatType(name, lines[i + 1].strip(), *parts)
    raise KeyError(f"{name} is not in {path.name}")


def draw(kind: BoatType, n: int, rng: np.random.Generator, spread: bool = True) -> Coefficients:
    """Coefficients for ``n`` particles; odd ones drift left, even ones right.

    ``spread=False`` gives every particle the table's average values.
    """
    left = np.arange(n) % 2 == 1
    eps = rng.standard_normal(n) * kind.downwind[2] if spread else np.zeros(n)
    # a particle must not be pushed upwind as the wind grows, so those draws are repeated
    while spread and (bad := kind.downwind[0] + eps / 20 < 0).any():
        eps[bad] = rng.standard_normal(bad.sum()) * kind.downwind[2]
    side = np.where(left[:, None], kind.left, kind.right)
    cross = rng.standard_normal(n) * side[:, 2] if spread else np.zeros(n)
    return Coefficients(
        down_slope=(kind.downwind[0] + eps / 20) * CM,
        down_offset=(kind.downwind[1] + eps / 2) * CM,
        cross_slope=(side[:, 0] + cross / 20) * CM,
        cross_offset=(side[:, 1] + cross / 2) * CM,
    )


def jibes(
    n: int, hours: int, rng: np.random.Generator, per_hour: float = JIBE_PER_HOUR
) -> np.ndarray:
    """(n, hours) of +1 or -1: whether each particle is on its first side or has switched."""
    switched = rng.random((n, hours)) < per_hour
    switched[:, 0] = False
    return np.where(np.cumsum(switched, axis=1) % 2 == 1, -1.0, 1.0)


def velocity(coefficients: Coefficients, wind: np.ndarray, sign: np.ndarray | float) -> np.ndarray:
    """Leeway velocity (n, 2), east and north in m/s, for wind (n, 2) blowing towards.

    ``sign`` flips the crosswind part after a jibe; 0 leaves only the downwind push.
    """
    speed = np.hypot(wind[:, 0], wind[:, 1])
    unit = np.divide(wind, speed[:, None], out=np.zeros(wind.shape), where=speed[:, None] > 0)
    down = coefficients.down_slope * speed + coefficients.down_offset
    cross = (coefficients.cross_slope * speed + coefficients.cross_offset) * sign
    east = down * unit[:, 0] + cross * unit[:, 1]
    north = down * unit[:, 1] - cross * unit[:, 0]
    return np.column_stack([east, north])
