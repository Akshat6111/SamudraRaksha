"""Tests that semi-synthetic boats are built as described, on made-up forcing."""

from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from netcdf_cubes import TIMES, uniform
from sim.drift import advect
from sim.leeway import FISHING, boat_type
from synthetic_boats import model_error, replay_error, sail, track_inputs, track_matrix

HOUR = np.timedelta64(1, "h")


def buoy_tracks() -> pd.DataFrame:
    """One wiggly 97 h track."""
    hours = np.arange(97)
    return pd.DataFrame(
        {
            "segment_id": "a",
            "time": TIMES[:97],
            "lat": 10 + 0.004 * hours + 0.02 * np.sin(hours / 7),
            "lon": 85 + 0.006 * hours + 0.03 * np.cos(hours / 11),
        }
    )


def setup(tmp_path: Path) -> tuple:
    cubes = uniform(tmp_path / "c.nc", 0.2, 0.1), uniform(tmp_path / "w.nc", 3.0, 6.0)
    cases = pd.DataFrame({"segment_id": ["a"], "t0": [TIMES[24]]})
    lat, lon = track_matrix(buoy_tracks(), cases)
    return cubes, cases, lat, lon


def test_the_track_matrix_is_hourly_from_a_day_before(tmp_path: Path) -> None:
    _, _, lat, _ = setup(tmp_path)
    np.testing.assert_allclose(lat[0], buoy_tracks()["lat"])


def test_buoy_windage_and_the_recorded_error_retrace_the_buoy(tmp_path: Path) -> None:
    cubes, cases, lat, lon = setup(tmp_path)
    error = model_error(*cubes, lat, lon, cases["t0"].to_numpy(), 0.01)
    begin = cases["t0"].to_numpy() - 24 * HOUR
    got = advect(
        *cubes,
        lat[:, 0],
        lon[:, 0],
        begin,
        0.01,
        hours=(24, 96),
        correction=replay_error(error, begin),
    )
    for hour, at in ((24, 24), (96, 96)):
        assert got.positions[hour][0][0] == pytest.approx(lat[0, at], abs=1e-5)
        assert got.positions[hour][1][0] == pytest.approx(lon[0, at], abs=1e-5)


def test_the_three_ways_of_reading_a_boat_track(tmp_path: Path) -> None:
    cubes, cases, lat, lon = setup(tmp_path)
    error = model_error(*cubes, lat, lon, cases["t0"].to_numpy(), 0.01)
    kind = boat_type(FISHING)
    boat = sail(*cubes, cases, lat[:, 0], lon[:, 0], error, kind, spread=False, seed=0)
    got = track_inputs(*cubes, boat, kind, 0.01)
    # the two ways that use the boat's own leeway share the error; only raw keeps its velocity
    np.testing.assert_allclose(got["equivalent"][:, 2:], got["raw"][:, 2:])
    np.testing.assert_allclose(got["raw"][:, :2], got["unchanged"][:, :2])
    extra = got["raw"][0, :2] - got["equivalent"][0, :2]
    wind = np.array([3.0, 6.0])
    assert extra == pytest.approx((0.0247 - 0.01) * wind, rel=0.02)
    # an unchanged buoy-style error also holds the extra push, which the boat error does not
    assert np.abs(got["unchanged"][0, 2:] - got["raw"][0, 2:]) == pytest.approx(extra, rel=0.05)
