"""Turn a probability grid into GeoJSON: cells to shade, and outlines of the 50% and 90% areas."""

import numpy as np
from sim.probability import Grid, area_km2, containment

CELLS_PERCENT = 99  # the thin tail outside this is not drawn, to keep responses small
OUTLINE_PERCENTS = (50, 90)
DECIMALS = 5  # about 1 m


def probability_map(grid: Grid) -> dict:
    """Cells, outlines and areas, ready for the web map."""
    out: dict = {"cells": cells(grid, containment(grid, CELLS_PERCENT))}
    for percent in OUTLINE_PERCENTS:
        mask = containment(grid, percent)
        out[f"outline{percent}"] = outline(grid, mask)
        out[f"area{percent}_km2"] = area_km2(grid, mask)
    return out


def cells(grid: Grid, mask: np.ndarray) -> dict:
    """One polygon per masked cell, with its probability."""
    lats, lons = _edges(grid.lats), _edges(grid.lons)
    features = []
    for row, col in zip(*np.nonzero(mask), strict=True):
        south, north, west, east = lats[row], lats[row + 1], lons[col], lons[col + 1]
        ring = [[west, south], [east, south], [east, north], [west, north], [west, south]]
        features.append(
            {
                "type": "Feature",
                "geometry": {"type": "Polygon", "coordinates": [ring]},
                "properties": {"p": float(grid.probability[row, col])},
            }
        )
    return {"type": "FeatureCollection", "features": features}


def outline(grid: Grid, mask: np.ndarray) -> dict:
    """The outer edges of the masked cells, holes included, as one MultiLineString."""
    lats, lons = _edges(grid.lats), _edges(grid.lons)
    padded = np.pad(mask, 1)
    # an edge is on the outline when the cells either side of it differ
    across = padded[1:, 1:-1] != padded[:-1, 1:-1]  # (row edge, col)
    along = padded[1:-1, 1:] != padded[1:-1, :-1]  # (row, col edge)
    lines = [
        [[lons[start], lats[row]], [lons[stop], lats[row]]]
        for row, edges in enumerate(across)
        for start, stop in _runs(edges)
    ]
    lines += [
        [[lons[col], lats[start]], [lons[col], lats[stop]]]
        for col, edges in enumerate(along.T)
        for start, stop in _runs(edges)
    ]
    return {
        "type": "Feature",
        "geometry": {"type": "MultiLineString", "coordinates": lines},
        "properties": {},
    }


def _edges(centres: np.ndarray) -> list[float]:
    """Cell boundaries from evenly spaced cell centres."""
    half = (centres[1] - centres[0]) / 2
    edges = np.append(centres - half, centres[-1] + half)
    return np.round(edges, DECIMALS).tolist()


def _runs(flags: np.ndarray) -> list[tuple[int, int]]:
    """(start, stop) of each unbroken run of True values."""
    change = np.flatnonzero(np.diff(np.concatenate([[0], flags.astype(np.int8), [0]])))
    return list(zip(change[::2].tolist(), change[1::2].tolist(), strict=True))
