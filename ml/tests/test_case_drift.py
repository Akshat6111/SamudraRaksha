"""Tests for the corrections applied while drifting cases, on made-up uniform forcing."""

from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from case_drift import deep_correction
from netcdf_cubes import uniform


def test_deep_correction_changes_drogued_buoys_only(tmp_path: Path) -> None:
    deep = uniform(tmp_path / "d.nc", 0.1, 0.2)
    cases = pd.DataFrame({"drogued": [True, False]})
    windage = {"drogued": -0.003, "undrogued": 0.009}
    correction = deep_correction(windage, deep_windage=0.005)(cases, deep)
    when = np.array(["2020-01-02"] * 2, dtype="datetime64[ns]")
    current, wind = np.full((2, 2), 0.5), np.full((2, 2), 10.0)
    got = correction(np.array([10.0, 10.0]), np.array([85.0, 85.0]), when, current, wind)
    # surface current swapped for the deep one, and the wind fraction for the deep fit
    assert got[0] == pytest.approx([0.1 - 0.5 + 0.08, 0.2 - 0.5 + 0.08])
    assert got[1].tolist() == [0.0, 0.0]
