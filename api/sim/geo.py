"""Distances on the Earth's surface."""

from collections.abc import Sequence

import numpy as np

EARTH_RADIUS_KM = 6371.0
EARTH_RADIUS_M = EARTH_RADIUS_KM * 1000


def distance_km(
    lat1: np.ndarray, lon1: np.ndarray, lat2: np.ndarray, lon2: np.ndarray
) -> np.ndarray:
    """Great-circle distance between two sets of positions given in degrees."""
    lat1, lon1, lat2, lon2 = (np.radians(v) for v in (lat1, lon1, lat2, lon2))
    half = np.sin((lat2 - lat1) / 2) ** 2
    half += np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    return 2 * EARTH_RADIUS_KM * np.arcsin(np.sqrt(half))


def inside_polygon(
    lat: np.ndarray, lon: np.ndarray, polygon: Sequence[tuple[float, float]]
) -> np.ndarray:
    """True for points inside the polygon of (lat, lon) corners; flat-earth, for small areas."""
    lat, lon = np.asarray(lat, dtype=float), np.asarray(lon, dtype=float)
    corners = np.asarray(polygon, dtype=float)
    if corners.ndim != 2 or corners.shape[1] != 2 or len(corners) < 3:
        raise ValueError("a polygon needs at least three (lat, lon) corners")
    inside = np.zeros(lat.shape, dtype=bool)
    for (lat1, lon1), (lat2, lon2) in zip(corners, np.roll(corners, -1, axis=0), strict=True):
        if lat1 == lat2:
            continue
        crosses = (lat1 > lat) != (lat2 > lat)
        inside ^= crosses & (lon < lon1 + (lat - lat1) / (lat2 - lat1) * (lon2 - lon1))
    return inside
