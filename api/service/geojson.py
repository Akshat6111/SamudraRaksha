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


def rings(grid: Grid, mask: np.ndarray) -> list[list[list[float]]]:
    """The edges of the masked cells as closed loops of (lon, lat), so a map can fill them.

    Holes come as loops of their own: fill with the even-odd rule. The last point is not a
    repeat of the first.
    """
    lats, lons = _edges(grid.lats), _edges(grid.lons)
    padded = np.pad(mask, 1)
    inside = padded[1:-1, 1:-1]
    # each side of a masked cell that faces an unmasked one, walked with the cell on the left
    sides = (
        (padded[:-2, 1:-1], (0, 0), (0, 1)),  # south
        (padded[1:-1, 2:], (0, 1), (1, 1)),  # east
        (padded[2:, 1:-1], (1, 1), (1, 0)),  # north
        (padded[1:-1, :-2], (1, 0), (0, 0)),  # west
    )
    after: dict[tuple[int, int], list[tuple[int, int]]] = {}
    for neighbour, start, stop in sides:
        for row, col in zip(*np.nonzero(inside & ~neighbour), strict=True):
            corner = (int(row) + start[0], int(col) + start[1])
            after.setdefault(corner, []).append((int(row) + stop[0], int(col) + stop[1]))
    loops = []
    while after:
        first = corner = next(iter(after))
        walked = []
        while True:
            walked.append(corner)
            ahead = after[corner]
            corner = ahead.pop()
            if not ahead:
                del after[walked[-1]]
            if corner == first:
                break
        loops.append([[lons[col], lats[row]] for row, col in _turns(walked)])
    return loops


def _turns(loop: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """Only the corners where a loop changes direction."""
    kept = []
    for i, here in enumerate(loop):
        before, ahead = loop[i - 1], loop[(i + 1) % len(loop)]
        if (here[0] - before[0], here[1] - before[1]) != (ahead[0] - here[0], ahead[1] - here[1]):
            kept.append(here)
    return kept


def _edges(centres: np.ndarray) -> list[float]:
    """Cell boundaries from evenly spaced cell centres."""
    half = (centres[1] - centres[0]) / 2
    edges = np.append(centres - half, centres[-1] + half)
    return np.round(edges, DECIMALS).tolist()


def _runs(flags: np.ndarray) -> list[tuple[int, int]]:
    """(start, stop) of each unbroken run of True values."""
    change = np.flatnonzero(np.diff(np.concatenate([[0], flags.astype(np.int8), [0]])))
    return list(zip(change[::2].tolist(), change[1::2].tolist(), strict=True))
