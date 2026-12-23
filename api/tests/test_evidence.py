"""Tests for applying searches and sightings to a saved run."""

from datetime import UTC, datetime, timedelta

import numpy as np
import pytest
from service.evidence import hour_index, reweight
from service.store import Evidence, Sighting, Sortie
from sim.engine import DriftResult

T0 = datetime(2020, 1, 1, tzinfo=UTC)
EAST_HALF = ((9.0, 85.0), (9.0, 87.0), (11.0, 87.0), (11.0, 85.0))
EVERYTHING = ((9.0, 80.0), (9.0, 90.0), (11.0, 90.0), (11.0, 80.0))


def run() -> DriftResult:
    """Four particles for two hours: two stay at 84.5 E and two at 85.5 E."""
    lon = np.tile([84.5, 84.5, 85.5, 85.5], (3, 1))
    return DriftResult(
        times=np.datetime64("2020-01-01T00", "ns") + np.arange(3) * np.timedelta64(1, "h"),
        lat=np.full((3, 4), 10.0),
        lon=lon,
        weights=np.full(4, 0.25),
        mode="physics",
        reason="test",
        land_share=0.0,
        left_box_share=0.0,
    )


def sortie(name: str = "a", pod: float = 1.0, area: tuple = EAST_HALF, hours: float = 1) -> Sortie:
    return Sortie(name, area, pod, T0 + timedelta(hours=hours))


def test_a_certain_search_empties_the_area_and_the_total_stays_one() -> None:
    got = reweight(run(), Evidence(sorties=(sortie(),)))
    np.testing.assert_allclose(got.weights, [0.5, 0.5, 0, 0])
    assert not got.skipped


def test_two_partial_searches_multiply() -> None:
    got = reweight(run(), Evidence(sorties=(sortie("a", 0.5), sortie("b", 0.5, hours=2))))
    assert got.weights[2] / got.weights[0] == pytest.approx(0.25)


def test_a_sighting_moves_the_weight_towards_it() -> None:
    seen = Sighting("s", 10.0, 85.5, T0, "debris")
    got = reweight(run(), Evidence(sightings=(seen,)))
    assert got.weights[2:].sum() > 0.99
    assert got.weights.sum() == pytest.approx(1)


def test_a_search_that_would_remove_everything_is_left_out() -> None:
    got = reweight(run(), Evidence(sorties=(sortie("all", area=EVERYTHING),)))
    assert "all" in got.skipped
    np.testing.assert_allclose(got.weights, 0.25)


def test_times_outside_the_run_are_left_out_with_a_warning() -> None:
    got = reweight(run(), Evidence(sorties=(sortie("late", hours=5),)))
    assert "late" in got.skipped and "late" in got.warnings[0]
    assert hour_index(run(), T0 + timedelta(hours=1, minutes=20)) == 1
    assert hour_index(run(), T0 - timedelta(hours=1)) is None
