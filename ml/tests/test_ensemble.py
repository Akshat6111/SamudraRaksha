"""Tests for the particle noise and coverage, on made-up data."""

import numpy as np
import pytest
from ensemble import CHI2, ellipse, fit_noise, step_variance
from sim.noise import noise


@pytest.mark.parametrize("tau_h", [0, 12])
def test_noise_has_the_stated_strength_and_memory(tau_h: int) -> None:
    errors = noise(20_000, 48, 0.1, tau_h, np.random.default_rng(0))
    assert errors[:, -1].std() == pytest.approx(0.1, rel=0.02)
    lag_one = np.corrcoef(errors[:, -2, 0], errors[:, -1, 0])[0, 1]
    assert lag_one == pytest.approx(np.exp(-1 / tau_h) if tau_h else 0.0, abs=0.02)
    moved = errors.sum(axis=1) * 3.6  # km
    assert moved.var() == pytest.approx(step_variance(0.1, tau_h, 48), rel=0.03)


def test_fit_recovers_the_noise_that_made_the_errors() -> None:
    rng = np.random.default_rng(0)
    errors = {}
    for h in (24, 48, 72):
        xy = rng.standard_normal((40_000, 2)) * np.sqrt(step_variance(0.12, 24, h))
        errors[h] = np.hypot(xy[:, 0], xy[:, 1])
    got = fit_noise(errors)
    assert got["tau_h"] == 24
    assert got["sigma"] == pytest.approx(0.12, abs=0.004)


def test_the_ellipse_holds_the_stated_share_of_a_gaussian_cloud() -> None:
    rng = np.random.default_rng(0)
    lat = 10 + rng.normal(0, 0.2, (4000, 500))
    lon = 85 + rng.normal(0, 0.3, (4000, 500))
    truth_lat, truth_lon = 10 + rng.normal(0, 0.2, 4000), 85 + rng.normal(0, 0.3, 4000)
    distance, scale = ellipse(lat, lon, truth_lat, truth_lon)
    for percent, chi2 in CHI2.items():
        assert (distance <= chi2).mean() == pytest.approx(percent / 100, abs=0.02)
    wanted = 0.2 * 111.195 * 0.3 * 111.195 * np.cos(np.radians(10))
    assert np.median(scale) == pytest.approx(wanted, rel=0.02)
