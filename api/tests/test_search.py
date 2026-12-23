"""Tests for the search update and the search plan, on made-up particle clouds."""

import numpy as np
import pytest
from sim.geo import inside_polygon
from sim.plan import Team, plan_search
from sim.probability import prob_grid
from sim.search import apply_search, apply_sighting

WEST = [(14.8, 84.8), (14.8, 85.2), (15.2, 85.2), (15.2, 84.8)]


def two_clouds(n: int = 4000) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Two equal clusters, at 85 E and 86 E."""
    rng = np.random.default_rng(0)
    lat = 15.0 + rng.normal(0, 0.04, n)
    lon = np.where(np.arange(n) % 2, 86.0, 85.0) + rng.normal(0, 0.04, n)
    return lat, lon, np.full(n, 1 / n)


def test_a_perfect_search_leaves_nothing_inside() -> None:
    lat, lon, weights = two_clouds()
    new = apply_search(lat, lon, weights, WEST, pod=1.0)
    assert new[inside_polygon(lat, lon, WEST)].sum() == 0
    assert new.sum() == pytest.approx(1.0)


def test_a_partial_search_scales_the_inside_by_what_it_would_miss() -> None:
    lat, lon = np.array([15.0, 15.0]), np.array([85.0, 86.0])
    new = apply_search(lat, lon, np.array([0.5, 0.5]), WEST, pod=0.7)
    assert new == pytest.approx([0.15 / 0.65, 0.5 / 0.65])


def test_a_search_that_would_remove_everything_is_refused() -> None:
    with pytest.raises(ValueError, match="all the probability"):
        apply_search(np.array([15.0]), np.array([85.0]), np.array([1.0]), WEST, pod=1.0)


def test_a_sighting_moves_the_probability_to_it() -> None:
    lat, lon, weights = two_clouds()
    got = apply_sighting(lat, lon, weights, 15.0, 86.0)
    assert got.weights[lon > 85.5].sum() == pytest.approx(1.0)
    assert got.weights.sum() == pytest.approx(1.0)
    assert got.warnings == []


def test_a_sighting_far_from_the_cloud_is_flagged_but_still_adds_to_one() -> None:
    lat, lon, weights = two_clouds()
    got = apply_sighting(lat, lon, weights, 18.0, 89.0)
    assert got.weights.sum() == pytest.approx(1.0)
    assert "far from every particle" in got.warnings[0]


def test_two_equal_teams_take_the_two_clusters() -> None:
    lat, lon, weights = two_clouds()
    teams = [Team("a", 15, 4, 2), Team("b", 15, 4, 2)]
    plan = plan_search(prob_grid(lat, lon, weights), teams)
    centres = sorted((a.west + a.east) / 2 for a in plan.assignments)
    assert centres == pytest.approx([85.0, 86.0], abs=0.05)
    assert 0 < plan.success <= 1
    assert plan.success == pytest.approx(sum(a.success for a in plan.assignments))


def test_each_planned_area_leaves_less_for_the_next() -> None:
    lat, lon, weights = two_clouds()
    teams = [Team(str(i), 15, 4, 2) for i in range(6)]
    plan = plan_search(prob_grid(lat, lon, weights), teams)
    found = [a.success for a in plan.assignments]
    assert found == sorted(found, reverse=True)
    assert all(0 <= a.pod <= 1 for a in plan.assignments)
    assert plan.success < 1


def test_searching_the_planned_area_removes_what_the_plan_expected() -> None:
    lat, lon, weights = two_clouds()
    grid = prob_grid(lat, lon, weights, smooth_cells=0)  # smoothing would blur the edges
    (area,) = plan_search(grid, [Team("a", 15, 4, 2)]).assignments
    inside = inside_polygon(lat, lon, area.polygon)
    assert weights[inside].sum() * area.pod == pytest.approx(area.success, rel=1e-6)
