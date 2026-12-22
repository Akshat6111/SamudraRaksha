import numpy as np
import pandas as pd
from buoys import build_segments, clean, drogued_flag, in_box, yearly_summary

T0 = pd.Timestamp("2015-01-01")


def track(hours: list[int], buoy: int = 1) -> pd.DataFrame:
    """A buoy moving east 0.01 degrees per hour, with fixes at the given hours."""
    h = np.array(hours)
    return pd.DataFrame(
        {
            "id": buoy,
            "time": T0 + pd.to_timedelta(h, unit="h"),
            "lat": 15.0,
            "lon": 85.0 + 0.01 * h,
            "ve": 0.3,
            "vn": 0.0,
            "drogued": True,
        }
    )


def test_box_includes_edges_and_excludes_outside() -> None:
    lat = np.array([5.0, 23.0, 4.99, 15.0, np.nan])
    lon = np.array([78.0, 99.0, 85.0, 99.01, 85.0])
    assert in_box(lat, lon).tolist() == [True, True, False, False, False]


def test_clean_drops_bad_velocity_and_duplicates() -> None:
    df = track([0, 1, 1, 2, 3])
    df.loc[3, "ve"] = -999.0
    df.loc[4, "vn"] = np.nan
    assert clean(df)["time"].tolist() == [T0, T0 + pd.Timedelta("1h")]


def test_three_hour_gap_is_filled() -> None:
    hours = [h for h in range(101) if h not in (50, 51)]
    out = build_segments(track(hours), step_h=1, max_gap_h=3)
    assert out["segment_id"].nunique() == 1
    assert len(out) == 101
    filled = out.loc[out["time"] == T0 + pd.Timedelta("50h"), "lon"].item()
    assert np.isclose(filled, 85.5)


def test_longer_gap_splits_the_track() -> None:
    hours = list(range(80)) + list(range(83, 170))
    out = build_segments(track(hours), step_h=1, max_gap_h=3)
    assert sorted(out["segment_id"].unique()) == ["1_0", "1_1"]
    assert out.groupby("segment_id").size().tolist() == [80, 87]


def test_segments_under_72_hours_are_dropped() -> None:
    assert build_segments(track(list(range(72))), step_h=1, max_gap_h=3).empty
    assert len(build_segments(track(list(range(73))), step_h=1, max_gap_h=3)) == 73


def test_buoys_never_share_a_segment() -> None:
    both = pd.concat([track(list(range(100)), 1), track(list(range(100, 200)), 2)])
    out = build_segments(both, step_h=1, max_gap_h=3)
    assert out.groupby("segment_id")["id"].nunique().max() == 1
    assert sorted(out["segment_id"].unique()) == ["1_0", "2_0"]


def test_six_hourly_keeps_its_step() -> None:
    out = build_segments(track(list(range(0, 97, 6))), step_h=6, max_gap_h=12)
    assert out["time"].diff().dropna().unique().tolist() == [pd.Timedelta("6h")]


def test_drogued_flag_handles_special_dates() -> None:
    time = pd.Series([T0, T0, T0, T0])
    lost = pd.Series(
        [T0 + pd.Timedelta("1h"), T0 - pd.Timedelta("1h"), pd.NaT, pd.Timestamp("1970-01-01")]
    )
    assert drogued_flag(time, lost).tolist() == [True, False, True, False]


def test_yearly_summary_counts_hours() -> None:
    out = build_segments(track(list(range(0, 97, 6))), step_h=6, max_gap_h=12)
    row = yearly_summary(out, step_h=6).loc[2015]
    assert (row["buoys"], row["segments"], row["hours"]) == (1, 1, 102)
