"""Checks on the replay's picking, drifting, scoring and pass rule."""

from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from netcdf_cubes import uniform
from replay import drift_clouds, passes, pick_pages, score_cloud, truth_at

T0 = pd.Timestamp("2020-01-01")


def test_pages_come_from_different_buoys_and_include_the_worst() -> None:
    ids = [f"c{i}" for i in range(20)]
    errors = pd.DataFrame(
        {"case_id": ids, "in_demo_box": True, "has_past": True, "with_track_48": range(20)}
    )
    cases = pd.DataFrame({"case_id": ids, "id": [f"b{i // 2}" for i in range(20)]})
    picked = pick_pages(errors, cases)
    buoys = [cases.set_index("case_id")["id"][case] for _, case in picked]
    assert len(set(buoys)) == len(picked) == 6
    assert picked[-1] == (99, "c19")


def test_cloud_without_noise_or_model_follows_the_current(tmp_path: Path) -> None:
    current = uniform(tmp_path / "current.nc", 0.5, 0.0)
    wind = uniform(tmp_path / "wind.nc", 0.0, 0.0)
    cases = pd.DataFrame({"lat0": [15.0], "lon0": [85.0], "t0": [T0], "drogued": [True]})
    got = drift_clouds(
        (current, wind, current),
        cases,
        {"drogued": 0.0, "undrogued": 0.0},
        None,
        (0.0, 0.0),
        particles=3,
        hours=(3, 24),
    )
    lat, lon = got[24]
    assert lat.shape == (1, 3)
    east_km = 0.5 * 24 * 3600 / 1000
    assert lon[0, 0] - 85 == pytest.approx(east_km / (111.2 * np.cos(np.radians(15))), rel=0.01)
    assert lat[0, 0] == pytest.approx(15.0, abs=1e-6)


def test_truth_inside_and_outside_the_areas() -> None:
    rng = np.random.default_rng(0)
    lat, lon = rng.normal(15.0, 0.05, 2000), rng.normal(85.0, 0.05, 2000)
    near = score_cloud(lat, lon, (15.0, 85.0))
    assert near["inside50"] and near["inside90"]
    assert near["area50"] < near["area90"]
    assert near["error_km"] < 1
    far = score_cloud(lat, lon, (16.0, 86.0))
    assert not far["inside50"] and not far["inside90"]


def test_truth_is_read_from_the_track_and_never_past_its_end() -> None:
    track = pd.DataFrame(
        {"time": [T0, T0 + pd.Timedelta(hours=2)], "lat": [10.0, 12.0], "lon": [80.0, 84.0]}
    )
    assert truth_at(track, T0, 1) == (11.0, 82.0)
    with pytest.raises(ValueError, match="does not reach"):
        truth_at(track, T0, 3)


def test_pass_rule() -> None:
    assert passes(0.9, (0.85, 0.94), 0.91)
    assert not passes(0.8, (0.74, 0.86), 0.91)
    assert not passes(0.45, (0.3, 0.95), 0.91)
