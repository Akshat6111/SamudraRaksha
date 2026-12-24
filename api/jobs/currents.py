"""Recent and forecast surface currents from the Copernicus global analysis-forecast.

Daily means on the same box and 1/12 degree grid as the GLORYS currents the models were trained
on. The login comes from ``COPERNICUSMARINE_SERVICE_USERNAME`` and ``..._PASSWORD``, or from an
earlier ``copernicusmarine login``.
"""

import logging
from datetime import date
from typing import Any

import numpy as np
from sim.forcing import ArrayCube

DATASET_ID = "cmems_mod_glo_phy-cur_anfc_0.083deg_P1D-m"
SURFACE_M = 0.49402499198913574
LAT_RANGE = (3.5, 24.5)
LON_RANGE = (76.5, 100.5)
# a daily mean is labelled with its date at 00:00 and stands for midday, as in training
MIDDAY = np.timedelta64(12, "h")


def to_cube(ds: Any) -> ArrayCube:  # an xarray.Dataset with one depth level
    """Surface currents as an in-memory grid, rounded to 1 mm/s so the file stays small."""
    data = {
        name: np.round(ds[var].transpose("time", "latitude", "longitude").values, 3)
        for name, var in (("u", "uo"), ("v", "vo"))
    }
    times = ds["time"].values.astype("datetime64[ns]") + MIDDAY
    return ArrayCube(times, ds["latitude"].values, ds["longitude"].values, data, step_h=24)


def fetch(first: date, last: date) -> ArrayCube:
    """Download the daily means of ``first`` to ``last``, both included."""
    import copernicusmarine  # slow to import, and only a real download needs it

    logging.getLogger("copernicusmarine").setLevel(logging.WARNING)
    ds = copernicusmarine.open_dataset(
        dataset_id=DATASET_ID,
        variables=["uo", "vo"],
        minimum_latitude=LAT_RANGE[0],
        maximum_latitude=LAT_RANGE[1],
        minimum_longitude=LON_RANGE[0],
        maximum_longitude=LON_RANGE[1],
        minimum_depth=SURFACE_M,
        maximum_depth=SURFACE_M + 0.01,
        start_datetime=first.isoformat(),
        end_datetime=last.isoformat(),
    )
    return to_cube(ds.isel(depth=0).load())
