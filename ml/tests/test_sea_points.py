"""Sea points against a made-up straight coast."""

import numpy as np
import sea_points

# land west of 83 E, sea east of it
LAND = [np.array([[80.0, 12.0], [83.0, 12.0], [83.0, 20.0], [80.0, 20.0], [80.0, 12.0]])]


def test_points_lie_out_to_sea_at_the_wanted_distances() -> None:
    coast = sea_points.coast_tree(LAND)
    got = sea_points.offshore_points((16.0, 82.99), LAND, coast)
    assert [km for km, _, _ in got] == [10, 25, 50]
    for km, lat, lon in got:
        assert lon > 83.0
        assert abs((lon - 83.0) * sea_points.SCALE[0] - km) <= 1.2
        assert abs(lat - 16.0) < 0.1


def test_land_and_sea_are_told_apart() -> None:
    points = np.array([[82.0, 16.0], [84.0, 16.0]])
    assert sea_points.on_land(points, LAND).tolist() == [True, False]
