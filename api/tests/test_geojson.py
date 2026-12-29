"""Tests for the map layers: the cells and outlines must match the masked cells."""

import numpy as np
import pytest
from service.geojson import cells, outline, probability_map, rings
from sim.probability import Grid, prob_grid

LATS = np.array([10.0, 11.0, 12.0])
LONS = np.array([80.0, 81.0, 82.0])


def grid(probability: list[list[float]]) -> Grid:
    return Grid(LATS, LONS, np.array(probability), cell_km=2)


def segments(mask: list[list[int]]) -> set:
    lines = outline(grid(np.zeros((3, 3))), np.array(mask, dtype=bool))["geometry"]["coordinates"]
    return {(tuple(a), tuple(b)) for a, b in lines}


def test_one_cell_is_outlined_by_its_four_sides() -> None:
    assert segments([[1, 0, 0], [0, 0, 0], [0, 0, 0]]) == {
        ((79.5, 9.5), (80.5, 9.5)),
        ((79.5, 10.5), (80.5, 10.5)),
        ((79.5, 9.5), (79.5, 10.5)),
        ((80.5, 9.5), (80.5, 10.5)),
    }


def test_neighbours_share_an_outline_with_no_line_between_them() -> None:
    assert segments([[1, 1, 0], [0, 0, 0], [0, 0, 0]]) == {
        ((79.5, 9.5), (81.5, 9.5)),
        ((79.5, 10.5), (81.5, 10.5)),
        ((79.5, 9.5), (79.5, 10.5)),
        ((81.5, 9.5), (81.5, 10.5)),
    }


def test_a_hole_has_its_own_outline() -> None:
    ring = segments([[1, 1, 1], [1, 0, 1], [1, 1, 1]])
    assert ((80.5, 10.5), (81.5, 10.5)) in ring
    assert len(ring) == 8


def test_cells_are_closed_squares_in_lon_lat_order() -> None:
    got = cells(grid([[0, 0, 0], [0, 0, 1.0], [0, 0, 0]]), np.eye(3, k=1, dtype=bool))
    ring = got["features"][1]["geometry"]["coordinates"][0]
    assert ring[0] == ring[-1] == [81.5, 10.5]
    assert got["features"][1]["properties"]["p"] == 1.0


def test_the_map_of_a_real_cloud_is_consistent() -> None:
    rng = np.random.default_rng(0)
    cloud = prob_grid(15 + rng.normal(0, 0.1, 5000), 85 + rng.normal(0, 0.1, 5000))
    got = probability_map(cloud)
    assert got["area50_km2"] < got["area90_km2"] <= len(got["cells"]["features"]) * 4
    shown = sum(f["properties"]["p"] for f in got["cells"]["features"])
    assert 0.99 <= shown <= 1


def filled(mask: list[list[int]]) -> set[tuple[int, int]]:
    """Which cells the loops of ``rings`` fill, by the even-odd rule, as a map would."""
    loops = rings(grid(np.zeros((3, 3))), np.array(mask, dtype=bool))
    out = set()
    for row, lat in enumerate(LATS):
        for col, lon in enumerate(LONS):
            crossings = sum(
                (a[1] > lat) != (b[1] > lat) and lon < a[0]
                for loop in loops
                for a, b in zip(loop, loop[1:] + loop[:1], strict=True)
            )
            if crossings % 2:
                out.add((row, col))
    return out


@pytest.mark.parametrize(
    "mask",
    [
        [[1, 0, 0], [0, 0, 0], [0, 0, 0]],
        [[1, 1, 1], [1, 0, 1], [1, 1, 1]],  # a hole
        [[1, 0, 1], [0, 1, 0], [1, 0, 1]],  # cells that touch only at corners
        [[1, 1, 0], [0, 0, 0], [0, 0, 1]],  # two parts
    ],
)
def test_rings_fill_exactly_the_masked_cells(mask: list[list[int]]) -> None:
    assert filled(mask) == set(zip(*(i.tolist() for i in np.nonzero(mask)), strict=True))


def test_a_straight_side_is_one_step_in_a_ring() -> None:
    (loop,) = rings(grid(np.zeros((3, 3))), np.array([[1, 1, 1], [0, 0, 0], [0, 0, 0]], dtype=bool))
    assert sorted(map(tuple, loop)) == [(79.5, 9.5), (79.5, 10.5), (82.5, 9.5), (82.5, 10.5)]
