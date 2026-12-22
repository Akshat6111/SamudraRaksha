"""Tests for the baseline drift, on made-up uniform forcing."""

from pathlib import Path

import numpy as np
import pandas as pd
import pytest
import xarray as xr
from buoys import distance_km
from drift import advect, persist
from forcing import Cube

TIMES = pd.date_range("2020-01-01", periods=121, freq="h")
T0 = np.array(["2020-01-01T00"], dtype="datetime64[ns]")


def uniform(path: Path, east: float, north: float) -> Cube:
    lats, lons = np.arange(5.0, 15.5, 0.5), np.arange(75.0, 95.5, 0.5)
    shape = (len(TIMES), len(lats), len(lons))
    dims = ("time", "latitude", "longitude")
    data = {"u": (dims, np.full(shape, east)), "v": (dims, np.full(shape, north))}
    coords = {"time": TIMES, "latitude": lats, "longitude": lons}
    xr.Dataset(data, coords).to_netcdf(path, engine="h5netcdf")
    return Cube([path], ("u", "v"), step_h=1)


def run(tmp_path: Path, current: tuple, wind: tuple, windage: float, lon0: float = 85.0):
    cubes = uniform(tmp_path / "c.nc", *current), uniform(tmp_path / "w.nc", *wind)
    return advect(*cubes, np.array([10.0]), np.array([lon0]), T0, windage)


def test_no_forcing_stays_put(tmp_path: Path) -> None:
    got = run(tmp_path, (0.0, 0.0), (0.0, 0.0), 0.02)
    for lat, lon in got.positions.values():
        assert (lat[0], lon[0]) == (10.0, 85.0)
    assert not got.left_box[0] and not got.touched_land[0]


def test_uniform_current_moves_the_right_distance_east(tmp_path: Path) -> None:
    got = run(tmp_path, (0.5, 0.0), (0.0, 0.0), 0.0)
    for hours, (lat, lon) in got.positions.items():
        assert lat[0] == pytest.approx(10.0)
        assert lon[0] > 85.0
        assert distance_km(10.0, 85.0, lat[0], lon[0]) == pytest.approx(1.8 * hours, rel=1e-3)


def test_windage_adds_that_share_of_the_wind(tmp_path: Path) -> None:
    lat, lon = run(tmp_path, (0.0, 0.0), (0.0, 10.0), 0.02).positions[24]
    assert lon[0] == pytest.approx(85.0)
    assert distance_km(10.0, 85.0, lat[0], lon[0]) == pytest.approx(0.2 * 86.4, rel=1e-3)


def test_leaving_the_stored_box_is_reported(tmp_path: Path) -> None:
    got = run(tmp_path, (1.0, 0.0), (0.0, 0.0), 0.0, lon0=94.9)
    assert got.left_box[0]


def test_persistence_repeats_the_last_day(tmp_path: Path) -> None:
    got = persist(np.array([10.0]), np.array([85.0]), np.array([9.8]), np.array([85.1]))
    assert got[48][0][0] == pytest.approx(10.4)
    assert got[48][1][0] == pytest.approx(84.8)


def test_persistence_without_a_past_is_empty() -> None:
    got = persist(np.array([10.0]), np.array([85.0]), np.array([np.nan]), np.array([np.nan]))
    assert np.isnan(got[24][0][0])


def test_zero_correction_changes_nothing(tmp_path: Path) -> None:
    cubes = uniform(tmp_path / "c.nc", 0.3, 0.1), uniform(tmp_path / "w.nc", 2.0, 5.0)
    start = (np.array([10.0]), np.array([85.0]), T0, 0.02)
    plain = advect(*cubes, *start)
    zero = advect(*cubes, *start, correction=lambda lat, *_: np.zeros((len(lat), 2)))
    np.testing.assert_array_equal(plain.positions[72][0], zero.positions[72][0])
    np.testing.assert_array_equal(plain.positions[72][1], zero.positions[72][1])


def test_constant_correction_moves_the_right_distance(tmp_path: Path) -> None:
    cubes = uniform(tmp_path / "c.nc", 0.0, 0.0), uniform(tmp_path / "w.nc", 0.0, 0.0)
    got = advect(
        *cubes,
        np.array([10.0]),
        np.array([85.0]),
        T0,
        0.0,
        correction=lambda lat, *_: np.tile([0.0, 0.5], (len(lat), 1)),
    )
    lat, lon = got.positions[24]
    assert distance_km(10.0, 85.0, lat[0], lon[0]) == pytest.approx(43.2, rel=1e-3)
