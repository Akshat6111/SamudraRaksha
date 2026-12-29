"""Checks that the accuracy page's numbers are picked from the right places."""

import pytest
from proof_data import LEADS, METHODS, build

KEYS = [key for _, key in METHODS]


def saved(split: str = "test") -> tuple[dict, dict, dict]:
    """Small stand-ins for the three saved result files."""
    methods = {
        key: {str(h): {"area_km2": [100.0 * i + h, 1.04, 2.06]} for h in LEADS}
        for i, key in enumerate(KEYS)
    }
    cover = {
        "cases": 10,
        "buoys": 3,
        **{str(h): {"coverage50": [0.5, 0.4, 0.6], "coverage90": [0.9, 0.8, 1.0]} for h in LEADS},
    }
    model = {
        "split": split,
        "models_commit": "abc",
        "found_km2": [1000],
        "groups": {"all": {"has_past": {"cases": 10, "buoys": 3, "methods": methods}}},
        "found": {"all": {"has_past": {k: {str(h): [0.25] for h in LEADS} for k in KEYS}}},
        "coverage": {"with_track": {"all": cover, "undrogued": cover}},
        "gate": {
            "conditions": [
                {
                    "model": "no_track",
                    "cases": 12,
                    "area_km2": 1.0,
                    "reference_area_km2": 2.0,
                    "difference": [-1.0, -2.0, 0.5],
                    "passed": False,
                }
            ]
        },
    }
    replay = {
        "cases": 5,
        "buoys": 2,
        "passed": False,
        "leads": {str(h): {"inside90": [0.9, 0.8, 1.0], "expected90": 0.89} for h in LEADS},
    }
    return model, {"all": cover}, replay


def test_physics_is_the_drogue_windage_run_and_ai_the_with_track_one() -> None:
    out = build(*saved())
    areas = {m["id"]: m["areaKm2"]["48"][0] for m in out["methods"]}
    assert list(areas) == ["circle", "current", "physics", "persistence", "ai"]
    assert areas["physics"] == 100.0 * KEYS.index("windage_drogue") + 48
    assert areas["ai"] == 100.0 * KEYS.index("with_track") + 48
    assert out["noTrack"]["passed"] is False


def test_validation_results_are_refused() -> None:
    with pytest.raises(ValueError, match="test results only"):
        build(*saved(split="validation"))
