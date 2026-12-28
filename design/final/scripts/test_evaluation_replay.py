"""Checks on the result numbers and on how the replayed buoy is picked."""

import pandas as pd
from evaluation_replay import EVALUATION, bar_areas, pick_replay


def test_bar_values_are_the_evaluation_rows_for_cases_with_a_track() -> None:
    areas = bar_areas(EVALUATION.read_text(encoding="utf-8"))
    assert areas == {"circle": 4674, "physics": 1908, "persistence": 1632, "ai": 938}


def test_replay_is_the_median_case_not_the_best() -> None:
    errors = pd.DataFrame(
        {
            "case_id": ["a", "b", "c", "far"],
            "in_demo_box": [True, True, True, False],
            "has_past": [True, True, True, True],
            "with_track_48": [2.0, 10.0, 40.0, 1.0],
        }
    )
    assert pick_replay(errors) == "b"
