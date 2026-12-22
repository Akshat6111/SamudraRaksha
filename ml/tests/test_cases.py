import numpy as np
import pandas as pd
import pytest
from cases import assign_split, check_split, drop_gappy, make_cases


def tracks(start: str, hours: int, buoy: int = 1, segment: int = 0) -> pd.DataFrame:
    """A buoy moving east 0.01 degrees per hour, one row per hour."""
    return pd.DataFrame(
        {
            "id": buoy,
            "segment_id": f"{buoy}_{segment}",
            "time": pd.date_range(start, periods=hours, freq="1h"),
            "lat": 15.0,
            "lon": 85.0 + 0.01 * np.arange(hours),
            "drogued": True,
            "gap_h": 1.0,
        }
    )


def test_truth_comes_from_the_right_hour() -> None:
    cases = make_cases(tracks("2010-01-01", 97))
    assert cases["t0"].dt.hour.unique().tolist() == [0, 6, 12, 18]
    assert len(cases) == 5
    first = cases.iloc[0]
    assert np.allclose(first[["lon0", "lon24", "lon48", "lon72"]].astype(float),
                       [85.0, 85.24, 85.48, 85.72])  # fmt: skip
    assert first["case_id"] == "1_0_2010010100"


def test_past_is_empty_until_the_segment_is_a_day_old() -> None:
    cases = make_cases(tracks("2010-01-01", 121))
    assert cases["has_past"].tolist() == [False] * 4 + [True] * 5
    assert np.isclose(cases.loc[4, "lon_past"], 85.0)


def test_no_case_reaches_into_the_next_segment() -> None:
    both = pd.concat([tracks("2010-01-01", 60), tracks("2010-01-10", 60, segment=1)])
    assert make_cases(both).empty


def test_six_hourly_tracks_use_their_own_step() -> None:
    six = tracks("2010-01-01", 97).iloc[::6].drop(columns="gap_h")
    cases = make_cases(six, step_h=6)
    assert np.isclose(cases.loc[0, "lon24"], 85.24)
    assert cases["max_gap_h"].isna().all()
    assert len(drop_gappy(cases)) == len(cases)


@pytest.mark.parametrize(("hour", "left"), [(0, 4), (72, 3), (10, 5)])
def test_long_gap_matters_only_at_start_or_truth(hour: int, left: int) -> None:
    df = tracks("2010-01-01", 97)
    df.loc[hour, "gap_h"] = 8.0
    assert len(drop_gappy(make_cases(df))) == left


def test_a_buoy_goes_to_its_latest_split() -> None:
    df = pd.concat([tracks("2015-06-01", 100), tracks("2016-06-01", 100, segment=1)])
    split = assign_split(make_cases(df), df)
    assert split["split"].unique().tolist() == ["validation"]
    assert split["t0"].dt.year.unique().tolist() == [2016]


def test_nothing_before_the_boundary_survives_for_a_later_buoy() -> None:
    df = tracks("2018-12-20", 24 * 20)
    split = assign_split(make_cases(df), df)
    assert split["t0"].min() == pd.Timestamp("2019-01-01")
    assert split["split"].unique().tolist() == ["test"]


def test_check_split_rejects_a_shared_buoy() -> None:
    df = tracks("2010-01-01", 97)
    split = assign_split(make_cases(df), df)
    check_split(split)
    split.loc[0, "split"] = "test"
    with pytest.raises(ValueError, match="more than one split"):
        check_split(split)
