"""Tests for the Gate 1 rule and its table, on made-up results."""

import importlib

from model_report import gate_table

evaluate = importlib.import_module("05_evaluate")


def results(upper: float) -> dict:
    """Scores where every AI-minus-baseline interval ends at ``upper``."""
    methods = ("no_track", "with_track", "windage_drogue", "persistence")
    by_method = {m: {"48": {"area_km2": [1000.0, 900.0, 1100.0]}} for m in methods}
    difference = {"48": [-100.0, -200.0, upper]}
    scores = {
        "cases": 10,
        "methods": by_method,
        "differences": {
            r: {"no_track": difference, "with_track": difference}
            for r in ("windage_drogue", "persistence")
        },
    }
    return {"groups": {"all": {"all_cases": scores, "has_past": scores}}}


def test_a_condition_passes_only_if_the_whole_interval_is_below_zero() -> None:
    assert all(c["passed"] for c in evaluate.gate(results(-1.0))["conditions"])
    assert not any(c["passed"] for c in evaluate.gate(results(0.0))["conditions"])
    assert not any(c["passed"] for c in evaluate.gate(results(5.0))["conditions"])


def test_the_table_names_all_three_conditions() -> None:
    text = gate_table(evaluate.gate(results(5.0)))
    assert text.count("**fail**") == 3
    assert "AI, with track beats 4. Persistence" in text
