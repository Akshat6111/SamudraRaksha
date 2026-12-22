"""Tests for the scores and the buoy bootstrap."""

import numpy as np
import pytest
from scoring import area_km2, area_quantiles, buoy_draws, interval, ratio_interval


def test_area_of_a_known_error() -> None:
    assert area_km2(10.0) == pytest.approx(314.159, rel=1e-5)


def test_one_buoy_gives_a_zero_width_interval() -> None:
    errors = np.linspace(1, 20, 50)[:, None]
    _, resampled = area_quantiles(errors, buoy_draws(np.full(50, 7), draws=20))
    low, high = interval(resampled)
    np.testing.assert_allclose(low, high)


def test_resamples_keep_whole_buoys() -> None:
    buoy = np.array([1, 1, 1, 2, 2])
    for rows in buoy_draws(buoy, draws=30):
        assert (buoy[rows] == 1).sum() % 3 == 0
        assert (buoy[rows] == 2).sum() % 2 == 0


def test_identical_methods_differ_by_exactly_zero() -> None:
    errors = np.random.default_rng(1).random(40)
    buoy = np.repeat(np.arange(8), 5)
    _, resampled = area_quantiles(np.column_stack([errors, errors]), buoy_draws(buoy, draws=50))
    assert (resampled[:, :, 0] - resampled[:, :, 1] == 0).all()


def test_same_seed_gives_the_same_resamples() -> None:
    buoy = np.repeat(np.arange(6), 3)
    for a, b in zip(buoy_draws(buoy, draws=10), buoy_draws(buoy, draws=10), strict=True):
        np.testing.assert_array_equal(a, b)


def test_missing_values_are_refused() -> None:
    with pytest.raises(ValueError, match="every case"):
        area_quantiles(np.array([[1.0], [np.nan]]), [np.array([0, 1])])


def test_ratio_interval_of_a_constant_ratio() -> None:
    bottom = np.arange(1.0, 13.0)
    low, high = ratio_interval(np.repeat(np.arange(4), 3), 0.02 * bottom, bottom, draws=100)
    assert low == pytest.approx(0.02) and high == pytest.approx(0.02)
