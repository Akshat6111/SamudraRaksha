"""Tests for the boat drift, on made-up uniform forcing."""

import numpy as np
import pytest
from sim.boat_drift import boat_cloud, leeway_correction
from sim.drift import advect
from sim.geo import distance_km
from sim.leeway import FISHING, boat_type, draw
from uniform_cubes import T0, uniform


def cloud(current: tuple, wind: tuple, n: int = 200, **options: float):
    cubes = uniform(*current), uniform(*wind)
    settings = {"sigma": 0.0, "tau_h": 0.0, "spread": False, "jibe_per_hour": 0.0} | options
    rng = np.random.default_rng(0)
    start = np.full(n, 10.0), np.full(n, 85.0), np.repeat(T0, n)
    return boat_cloud(*cubes, *start, boat_type(FISHING), rng=rng, **settings)


def test_nothing_moves_without_current_wind_spread_or_noise() -> None:
    for lat, lon in cloud((0.0, 0.0), (0.0, 0.0)).positions.values():
        assert (lat == 10.0).all() and (lon == 85.0).all()


def test_the_cloud_splits_left_and_right_of_the_wind() -> None:
    lat, lon = cloud((0.0, 0.0), (0.0, 10.0)).positions[24]
    total = np.hypot(21.34, 23.85)
    assert distance_km(10.0, 85.0, lat, lon) == pytest.approx(np.full(200, total), rel=2e-3)
    assert (lon[::2] > 85).all() and (lon[1::2] < 85).all()
    assert (lat > 10).all()


def test_jibing_pulls_the_two_sides_together() -> None:
    fixed = cloud((0.0, 0.0), (0.0, 10.0)).positions[72][1]
    switching = cloud((0.0, 0.0), (0.0, 10.0), jibe_per_hour=0.04).positions[72][1]
    assert np.abs(switching - 85).mean() < 0.6 * np.abs(fixed - 85).mean()


def test_the_current_still_carries_the_boat() -> None:
    lat, lon = cloud((0.5, 0.0), (0.0, 0.0)).positions[24]
    assert distance_km(10.0, 85.0, lat, lon) == pytest.approx(np.full(200, 43.2), rel=1e-3)


def test_leeway_adds_to_another_correction() -> None:
    cubes = uniform(0.0, 0.0), uniform(0.0, 10.0)
    mean = draw(boat_type(FISHING), 1, np.random.default_rng(0), spread=False)

    def east(lat, *_):  # noqa: ANN001, ANN002, ANN202
        return np.tile([0.5, 0.0], (len(lat), 1))

    correction = leeway_correction(mean, T0, base=east)
    got = advect(*cubes, np.array([10.0]), np.array([85.0]), T0, 0.0, correction=correction)
    lat, lon = got.positions[24]
    assert distance_km(10.0, 85.0, lat[0], 85.0) == pytest.approx(21.34, rel=1e-3)
    assert distance_km(10.0, 85.0, 10.0, lon[0]) == pytest.approx(43.2, rel=3e-3)
