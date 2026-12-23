"""Update particle weights when a search finds nothing, or when something is seen.

A weight belongs to a whole path, so reweighting at one time also changes every later map.
"""

from collections.abc import Sequence
from dataclasses import dataclass, field

import numpy as np

from sim.geo import distance_km, inside_polygon

SIGHTING_KM = 5.0  # position error allowed for a reported sighting
FAR_SIGMAS = 3.0
FEW_PARTICLES = 100


@dataclass
class SightingUpdate:
    """New weights, and warnings to show with the map."""

    weights: np.ndarray
    warnings: list[str] = field(default_factory=list)


def apply_search(
    lat: np.ndarray,
    lon: np.ndarray,
    weights: np.ndarray,
    polygon: Sequence[tuple[float, float]],
    pod: float,
) -> np.ndarray:
    """Weights after an area was searched and nothing was found.

    ``lat`` and ``lon`` are the particles at the time of the search, and ``pod`` is the chance
    the search would have seen the boat had it been inside.
    """
    if not 0 <= pod <= 1:
        raise ValueError("pod must be between 0 and 1")
    new = np.where(inside_polygon(lat, lon, polygon), weights * (1 - pod), weights)
    total = new.sum()
    if total <= 0:
        raise ValueError("this search would remove all the probability")
    return new / total


def apply_sighting(
    lat: np.ndarray,
    lon: np.ndarray,
    weights: np.ndarray,
    seen_lat: float,
    seen_lon: float,
    sigma_km: float = SIGHTING_KM,
) -> SightingUpdate:
    """Weights after debris or the boat was reported at a point.

    ``lat`` and ``lon`` are the particles at the time of the sighting. Each is weighted by a
    Gaussian of its distance to the point.
    """
    if sigma_km <= 0:
        raise ValueError("sigma_km must be positive")
    distance = distance_km(lat, lon, seen_lat, seen_lon)
    with np.errstate(divide="ignore"):  # a weight of 0 stays 0
        log = np.log(weights) - 0.5 * (distance / sigma_km) ** 2
    new = np.exp(log - log.max())  # in log space, so a distant sighting does not underflow
    new /= new.sum()
    warnings = []
    if distance[weights > 0].min() > FAR_SIGMAS * sigma_km:
        warnings.append("the sighting is far from every particle; check it before trusting it")
    if effective_count(new) < min(FEW_PARTICLES, 0.5 * len(new)):
        warnings.append("only a few particles still matter; treat the map with care")
    return SightingUpdate(new, warnings)


def effective_count(weights: np.ndarray) -> float:
    """How many equally weighted particles would carry the same information."""
    return float(1 / np.sum(weights**2))
