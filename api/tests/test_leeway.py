"""Tests for the boat leeway, on the real table and made-up wind."""

import numpy as np
import pytest
from sim.leeway import BOAT_TYPES, FISHING, boat_type, draw, jibes, velocity

DAY_S = 86_400


def test_the_three_rows_are_read_exactly() -> None:
    got = {name: boat_type(name) for name in BOAT_TYPES}
    assert got[FISHING].downwind == (2.47, 0.0, 12.0)
    assert got[FISHING].right == (2.76, 0.0, 9.4)
    assert got[FISHING].left == (-2.76, 0.0, 9.4)
    assert got["SKIFF-1"].downwind == (3.15, 0.0, 2.2)
    assert got["SKIFF-3"].right == (0.39, 0.0, 2.9)


def test_an_unknown_type_is_refused() -> None:
    with pytest.raises(KeyError):
        boat_type("SUBMARINE")


def test_a_day_of_10_ms_wind_moves_the_slope_times_that() -> None:
    mean = draw(boat_type(FISHING), 2, np.random.default_rng(0), spread=False)
    north_wind = np.tile([0.0, 10.0], (2, 1))
    moved_km = velocity(mean, north_wind, 1.0) * DAY_S / 1000
    assert moved_km[:, 1] == pytest.approx([21.34, 21.34], abs=0.01)  # 2.47% of 10 m/s
    assert moved_km[:, 0] == pytest.approx([23.85, -23.85], abs=0.01)  # first right, then left


@pytest.mark.parametrize("towards", [(1, 0), (0, -1), (-1, 0), (0.6, 0.8)])
def test_downwind_and_right_turn_with_the_wind(towards: tuple[float, float]) -> None:
    mean = draw(boat_type(FISHING), 1, np.random.default_rng(0), spread=False)
    got = velocity(mean, 10 * np.array([towards]), 1.0)[0]
    right = np.array([towards[1], -towards[0]])
    assert got @ towards == pytest.approx(0.247)
    assert got @ right == pytest.approx(0.276)


def test_sign_zero_leaves_only_the_downwind_push() -> None:
    mean = draw(boat_type(FISHING), 1, np.random.default_rng(0), spread=False)
    got = velocity(mean, np.array([[0.0, 10.0]]), 0.0)[0]
    assert got == pytest.approx([0.0, 0.247])


def test_no_wind_and_no_spread_means_no_leeway() -> None:
    mean = draw(boat_type(FISHING), 4, np.random.default_rng(0), spread=False)
    assert (velocity(mean, np.zeros((4, 2)), 1.0) == 0).all()


@pytest.mark.parametrize("name", BOAT_TYPES)
def test_the_spread_at_10_ms_matches_the_table(name: str) -> None:
    kind = boat_type(name)
    got = draw(kind, 100_000, np.random.default_rng(0))
    down = (got.down_slope * 10 + got.down_offset) * 100  # cm/s
    assert down.mean() == pytest.approx(10 * kind.downwind[0], rel=0.01)
    assert down.std() == pytest.approx(kind.downwind[2], rel=0.02)
    assert (got.down_slope >= 0).all()
    right = (got.cross_slope[::2] * 10 + got.cross_offset[::2]) * 100
    assert right.mean() == pytest.approx(10 * kind.right[0], abs=0.15)
    assert right.std() == pytest.approx(kind.right[2], rel=0.02)


def test_jibes_happen_at_the_stated_rate() -> None:
    got = jibes(20_000, 72, np.random.default_rng(0), 0.04)
    assert (got[:, 0] == 1).all()
    assert (np.diff(got, axis=1) != 0).mean() == pytest.approx(0.04, abs=0.001)
    assert (jibes(10, 72, np.random.default_rng(0), 0.0) == 1).all()
