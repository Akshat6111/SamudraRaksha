"""Made-up uniform forcing for tests."""

import numpy as np
from sim.forcing import ArrayCube

TIMES = np.datetime64("2020-01-01T00", "ns") + np.arange(121) * np.timedelta64(1, "h")
T0 = np.array(["2020-01-01T00"], dtype="datetime64[ns]")


def uniform(east: float, north: float) -> ArrayCube:
    """The same velocity everywhere over 5-15 N, 75-95 E, for five days."""
    lats, lons = np.arange(5.0, 15.5, 0.5), np.arange(75.0, 95.5, 0.5)
    shape = (len(TIMES), len(lats), len(lons))
    data = {"u": np.full(shape, east), "v": np.full(shape, north)}
    return ArrayCube(TIMES, lats, lons, data, step_h=1)
