"""Checks on the coastline backdrop."""

import numpy as np
from make_coast import NORTH_END, SOUTH_END, WIDTH, coast_line, to_picture


def test_coast_line_keeps_the_stretch_between_the_two_ends() -> None:
    ring = np.array([(90.0, 22.0), NORTH_END, (82.0, 17.0), SOUTH_END, (77.0, 8.0)])
    assert coast_line(ring).tolist() == ring[1:4].tolist()


def test_to_picture_spans_the_width_with_north_at_the_top() -> None:
    picture = to_picture(np.array([(80.0, 15.0), (85.0, 19.0)]))
    assert picture[:, 0].tolist() == [0.0, WIDTH]
    assert picture[0, 1] > picture[1, 1] == 0.0
