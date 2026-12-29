"""Made-up uniform forcing for tests."""

import numpy as np
from sim.forcing import ArrayCube

START = np.datetime64("2020-01-01T00", "ns")
T0 = np.array(["2020-01-01T00"], dtype="datetime64[ns]")


def uniform(east: float, north: float, hours: int = 120) -> ArrayCube:
    """The same velocity everywhere over 5-15 N, 75-95 E, for five days by default."""
    times = START + np.arange(hours + 1) * np.timedelta64(1, "h")
    lats, lons = np.arange(5.0, 15.5, 0.5), np.arange(75.0, 95.5, 0.5)
    shape = (len(times), len(lats), len(lons))
    data = {"u": np.full(shape, east), "v": np.full(shape, north)}
    return ArrayCube(times, lats, lons, data, step_h=1)
