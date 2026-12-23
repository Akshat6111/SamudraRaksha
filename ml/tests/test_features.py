"""Tests for the model inputs and the fitting rows, on made-up data."""

import numpy as np
import pandas as pd
import pytest
from model import matrix
from sim.features import (
    BASE,
    DEEP,
    ERROR,
    LIVE_SOURCES,
    SHORE,
    STOKES,
    TRACK,
    build,
    velocity_between,
)
from training_data import fit_cases, fit_rows, smoothed, track_rows

ALL = (*BASE, *DEEP, *TRACK, *ERROR, *STOKES, *SHORE)


def sampled_rows() -> pd.DataFrame:
    """Four days of one buoy, moving north, with sampled forcing."""
    time = pd.date_range("2015-03-01", periods=97, freq="h")
    out = pd.DataFrame({"segment_id": "1_0", "time": time})
    out["lat"] = 10 + np.arange(97) * 0.01
    out["lon"], out["ve"], out["vn"], out["gap_h"] = 85.0, 0.0, 0.3, 1.0
    for i, name in enumerate(("cur_u", "cur_v", "wind_u", "wind_v", "deep_u", "deep_v")):
        out[name] = 0.1 * (i + 1)
    return out


def one_case(drogued: bool = True) -> pd.DataFrame:
    case = {"segment_id": "1_0", "t0": pd.Timestamp("2015-03-02"), "drogued": drogued}
    case |= {"split": "train", "has_past": True}
    case |= {"past_u": 0.2, "past_v": 0.3, "err_u": 0.01, "err_v": 0.02}
    return pd.DataFrame([case])


def test_every_feature_has_a_live_source() -> None:
    assert set(ALL) == set(LIVE_SOURCES)


def test_a_feature_without_a_live_source_is_rejected() -> None:
    empty = np.zeros((1, 2))
    with pytest.raises(ValueError, match="live source"):
        build(("tide",), [10], [85], ["2020-01-01"], empty, empty, [False])


def test_training_and_drifting_build_the_same_features() -> None:
    rows = track_rows(sampled_rows(), one_case())
    rows["stokes_u"], rows["stokes_v"], rows["coast_km"], rows["depth_m"] = 0.1, 0.2, 30.0, 900.0
    pair = lambda name: rows[[f"{name}_u", f"{name}_v"]].to_numpy()  # noqa: E731
    drifting = build(
        ALL,
        rows["lat"].to_numpy(),
        rows["lon"].to_numpy(),
        rows["time"].to_numpy(),
        pair("cur"),
        pair("wind"),
        rows["drogued"].to_numpy(),
        pair("deep"),
        pair("past"),
        ((rows["time"] - rows["t0"]) / pd.Timedelta(hours=1)).to_numpy(),
        pair("err"),
        pair("stokes"),
        rows[["coast_km", "depth_m"]].to_numpy(),
    )
    np.testing.assert_array_equal(matrix(ALL, rows), drifting)


def test_deep_current_is_blank_for_undrogued_buoys() -> None:
    rows = track_rows(sampled_rows(), one_case(drogued=False))
    assert np.isnan(matrix(DEEP, rows)).all()
    rows = track_rows(sampled_rows(), one_case(drogued=True))
    assert np.isfinite(matrix(DEEP, rows)).all()


def test_the_track_stays_frozen_at_the_start() -> None:
    rows = track_rows(sampled_rows(), one_case())
    assert rows["fix_age_h"].tolist() == list(range(0, 73, 3))
    assert rows["past_u"].nunique() == 1 and rows["time"].min() == pd.Timestamp("2015-03-02")


def test_velocity_between_two_positions() -> None:
    got = velocity_between(np.array([10.0]), np.array([85.0]), np.array([11.0]), np.array([85.0]))
    assert got[0, 0] == pytest.approx(0.0)
    assert got[0, 1] == pytest.approx(111_195 / 86_400, rel=1e-3)


def tracks(buoy: int, start: str) -> pd.DataFrame:
    return pd.DataFrame({"id": buoy, "time": pd.date_range(start, periods=48, freq="h")})


def test_fit_rows_keep_each_split_to_its_years_and_drop_test_buoys() -> None:
    cases = pd.DataFrame({"id": [1, 2, 3], "split": ["train", "validation", "test"]})
    rows = fit_rows(
        pd.concat([tracks(1, "2014-01-01"), tracks(2, "2015-12-31"), tracks(3, "2020-01-01")]),
        cases,
    )
    assert set(rows["id"]) == {1, 2}
    assert rows.loc[rows["id"] == 2, "time"].dt.year.min() == 2016
    assert set(fit_cases(cases)["id"]) == {1, 2}


def test_a_buoy_in_both_train_and_test_is_an_error() -> None:
    cases = pd.DataFrame({"id": [1, 1], "split": ["train", "test"]})
    with pytest.raises(ValueError, match="test buoy"):
        fit_rows(tracks(1, "2014-01-01"), cases)


def test_extras_are_built_the_same_way_in_training_and_drifting() -> None:
    rows = track_rows(sampled_rows(), one_case())
    rows["stokes_u"], rows["stokes_v"], rows["coast_km"], rows["depth_m"] = 0.1, 0.2, 30.0, 900.0
    got = matrix((*STOKES, *SHORE), rows)
    np.testing.assert_allclose(got, np.tile([0.1, 0.2, 30.0, 900.0], (len(rows), 1)), rtol=1e-6)


def test_smoothing_stays_inside_one_track() -> None:
    rows = sampled_rows().iloc[:20].assign(split="train")
    rows.loc[rows.index[10:], "segment_id"] = "1_1"
    values = np.zeros((20, 2))
    values[10:] = 1.0
    np.testing.assert_array_equal(smoothed(rows, values, 6), values)
    spike = np.zeros((20, 2))
    spike[5] = 7.0
    got = smoothed(rows, spike, 6)
    # windows are cut short at both ends of the 10-row track, so those averages differ
    assert got[1:10, 0].tolist() == pytest.approx([0, 7 / 6, 1, 1, 1, 1, 7 / 6, 7 / 5, 0])
