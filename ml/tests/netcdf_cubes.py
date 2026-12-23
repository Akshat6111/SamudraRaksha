"""Made-up uniform forcing written to NetCDF, as ml's ``Cube`` reads it."""

from pathlib import Path

import numpy as np
import pandas as pd
import xarray as xr
from forcing import Cube

TIMES = pd.date_range("2020-01-01", periods=121, freq="h")


def uniform(path: Path, east: float, north: float) -> Cube:
    """The same velocity everywhere over 5-15 N, 75-95 E, for five days."""
    lats, lons = np.arange(5.0, 15.5, 0.5), np.arange(75.0, 95.5, 0.5)
    shape = (len(TIMES), len(lats), len(lons))
    dims = ("time", "latitude", "longitude")
    data = {"u": (dims, np.full(shape, east)), "v": (dims, np.full(shape, north))}
    coords = {"time": TIMES, "latitude": lats, "longitude": lons}
    xr.Dataset(data, coords).to_netcdf(path, engine="h5netcdf")
    return Cube([path], ("u", "v"), step_h=1)
