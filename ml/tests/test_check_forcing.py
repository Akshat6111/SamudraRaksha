"""Tests for the statistics used by the forcing checks."""

import numpy as np
import pytest
from check_forcing import buoy_interval, compare, fit_windage

TRUTH = np.array([[1.0, 0.0], [0.0, 1.0], [-1.0, 0.0], [0.0, -1.0]])


def test_perfect_guess_has_no_error() -> None:
    got = compare(TRUTH, TRUTH)
    assert got["rmse_ms"] == 0
    assert got["corr_east"] == pytest.approx(1)


def test_constant_guess_reports_no_correlation() -> None:
    got = compare(TRUTH, np.zeros_like(TRUTH))
    assert got["rmse_ms"] == pytest.approx(1)
    assert got["speed_bias_ms"] == pytest.approx(-1)
    assert "corr_east" not in got


def test_windage_is_recovered() -> None:
    wind = TRUTH * 8
    current = np.full_like(TRUTH, 0.2)
    assert fit_windage(current + 0.02 * wind, current, wind) == pytest.approx(0.02)


def test_interval_favours_the_closer_guess() -> None:
    buoy = np.array([1, 1, 2, 2])
    low, high = buoy_interval(buoy, TRUTH, TRUTH, TRUTH + 1)
    assert low <= high < 0
