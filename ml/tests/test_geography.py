"""Tests for distance to coast and depth, on a made-up grid."""

import numpy as np
import pytest
from geography import Shore


def test_distance_grows_away_from_the_coast_and_land_is_zero() -> None:
    lats, lons = np.arange(10.0, 15.1, 1.0), np.arange(80.0, 85.1, 1.0)
    depth = np.full((len(lats), len(lons)), 1000.0)
    depth[:, 0] = np.nan  # a coast along 80 E
    got = Shore(lats, lons, depth).sample([12.0, 12.0, 12.0], [80.0, 81.0, 83.0])
    assert got[0].tolist() == [0.0, 0.0]
    assert got[1, 0] == pytest.approx(108.8, rel=1e-2)
    assert got[2, 0] == pytest.approx(3 * got[1, 0], rel=1e-2)
    assert got[2, 1] == 1000.0
