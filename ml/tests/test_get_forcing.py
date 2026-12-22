"""Tests for how a downloaded tile is saved."""

import importlib
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
import xarray as xr
from forcing_tiles import WIND_NEW, Tile

get_forcing = importlib.import_module("02_get_forcing")


def test_wind_is_block_averaged_onto_the_half_degree_grid(tmp_path: Path) -> None:
    lat = 4.0625 + 0.125 * np.arange(8)
    lon = 77.0625 + 0.125 * np.arange(4)
    times = pd.date_range("2020-01-01", periods=2, freq="h")
    values = np.broadcast_to(lat[:, None], (2, 8, 4))
    dims = ("time", "latitude", "longitude")
    raw = tmp_path / "raw.nc"
    xr.Dataset(
        {v: (dims, values) for v in WIND_NEW.variables},
        {"time": times, "latitude": lat, "longitude": lon},
    ).to_netcdf(raw, engine="h5netcdf")
    tile = Tile("t", WIND_NEW, times[0], times[-1], (lat[0], lat[-1]), (lon[0], lon[-1]), 4)
    out = tmp_path / "out" / "t.nc"

    get_forcing.save(raw, tile, out, 0.01)

    with xr.open_dataset(out, engine="h5netcdf") as ds:
        assert ds["latitude"].values.tolist() == [4.25, 4.75]
        assert ds["longitude"].values.tolist() == [77.25]
        assert ds["eastward_wind"].values[0, :, 0] == pytest.approx([4.25, 4.75], abs=0.01)


def test_a_tile_of_the_wrong_shape_is_rejected(tmp_path: Path) -> None:
    times = pd.date_range("2020-01-01", periods=2, freq="h")
    raw = tmp_path / "raw.nc"
    dims = ("time", "latitude", "longitude")
    xr.Dataset(
        {v: (dims, np.zeros((2, 4, 4))) for v in WIND_NEW.variables},
        {"time": times, "latitude": np.arange(4.0), "longitude": np.arange(4.0)},
    ).to_netcdf(raw, engine="h5netcdf")
    tile = Tile("t", WIND_NEW, times[0], times[-1], (4.0, 4.875), (77.0, 77.375), 4)
    with pytest.raises(SystemExit, match="expected"):
        get_forcing.save(raw, tile, tmp_path / "t.nc", 0.01)
