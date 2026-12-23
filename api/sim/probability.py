"""Turn a particle cloud into a probability map on square cells.

A boat's cloud can split in two (drifting left or right of the wind), so search areas come from
the most probable cells, not from an ellipse around the mean.
"""

from dataclasses import dataclass

import numpy as np
from scipy.ndimage import gaussian_filter

from sim.geo import EARTH_RADIUS_KM

CELL_KM = 2.0
SMOOTH_CELLS = 1.0  # a few thousand particles are thin over thousands of cells
KM_PER_DEG = EARTH_RADIUS_KM * np.pi / 180


@dataclass
class Grid:
    """Probability per cell, shaped (lat, lon); ``lats`` and ``lons`` are cell centres."""

    lats: np.ndarray
    lons: np.ndarray
    probability: np.ndarray
    cell_km: float


def prob_grid(
    lat: np.ndarray,
    lon: np.ndarray,
    weights: np.ndarray | None = None,
    cell_km: float = CELL_KM,
    smooth_cells: float = SMOOTH_CELLS,
) -> Grid:
    """Bin weighted particles into cells; the probabilities sum to 1."""
    lat, lon = np.asarray(lat, dtype=float), np.asarray(lon, dtype=float)
    dlat = cell_km / KM_PER_DEG
    dlon = dlat / np.cos(np.radians(lat.mean()))
    pad = int(np.ceil(4 * smooth_cells)) + 1  # room for the smoothing to spread into
    edges = []
    for values, step in ((lat, dlat), (lon, dlon)):
        cells = int(np.floor((values.max() - values.min()) / step)) + 1 + 2 * pad
        edges.append(values.min() - pad * step + step * np.arange(cells + 1))
    counts, _, _ = np.histogram2d(lat, lon, bins=edges, weights=weights)
    if smooth_cells:
        counts = gaussian_filter(counts, smooth_cells, mode="constant")
    centres = [(e[:-1] + e[1:]) / 2 for e in edges]
    return Grid(centres[0], centres[1], counts / counts.sum(), cell_km)


def containment(grid: Grid, percent: float) -> np.ndarray:
    """Mask of the fewest cells that together hold at least ``percent`` of the probability."""
    flat = grid.probability.ravel()
    order = np.argsort(flat)[::-1]
    needed = int(np.searchsorted(np.cumsum(flat[order]), percent / 100 - 1e-9)) + 1
    mask = np.zeros(flat.shape, dtype=bool)
    mask[order[:needed]] = True
    return mask.reshape(grid.probability.shape)


def area_km2(grid: Grid, mask: np.ndarray) -> float:
    """Area of the masked cells."""
    return float(mask.sum()) * grid.cell_km**2
