"""Tests for the probability map, on made-up particle clouds."""

import numpy as np
import pytest
from scipy.ndimage import label
from sim.probability import area_km2, containment, prob_grid


def cloud(lat: float, lon: float, n: int = 5000, sd: float = 0.05) -> tuple:
    rng = np.random.default_rng(0)
    return lat + rng.normal(0, sd, n), lon + rng.normal(0, sd, n)


def test_probabilities_sum_to_one_and_the_areas_hold_their_share() -> None:
    grid = prob_grid(*cloud(15.0, 85.0))
    assert grid.probability.sum() == pytest.approx(1.0)
    half, most = containment(grid, 50), containment(grid, 90)
    assert grid.probability[half].sum() >= 0.5
    assert grid.probability[most].sum() >= 0.9
    assert (most | half).sum() == most.sum()
    assert area_km2(grid, half) < area_km2(grid, most)


def test_cells_are_the_stated_size() -> None:
    grid = prob_grid(*cloud(15.0, 85.0), cell_km=2.0)
    assert np.diff(grid.lats)[0] * 111.195 == pytest.approx(2.0, rel=1e-3)
    east = np.diff(grid.lons)[0] * 111.195 * np.cos(np.radians(15.0))
    assert east == pytest.approx(2.0, rel=1e-2)


def test_weights_move_the_probability() -> None:
    lat, lon = np.array([15.0, 15.5]), np.array([85.0, 85.0])
    grid = prob_grid(lat, lon, weights=np.array([3.0, 1.0]), smooth_cells=0)
    assert sorted(grid.probability[grid.probability > 0]) == pytest.approx([0.25, 0.75])


def test_a_split_cloud_gives_two_search_areas() -> None:
    first, second = cloud(15.0, 85.0), cloud(15.0, 86.0)
    grid = prob_grid(np.r_[first[0], second[0]], np.r_[first[1], second[1]])
    assert label(containment(grid, 50))[1] == 2
