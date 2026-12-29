"""Pick the numbers the public accuracy page shows out of the saved test results."""

from typing import Any

LEADS = (24, 48, 72)
# the order the page draws them in, and the name each has in model_test.json
METHODS = (
    ("circle", "circle"),
    ("current", "current"),
    ("physics", "windage_drogue"),
    ("persistence", "persistence"),
    ("ai", "with_track"),
)


def _interval(values: list[float], digits: int) -> list[float]:
    """A value with the low and high ends of its interval, rounded."""
    return [round(v, digits) for v in values]


def _coverage(group: dict[str, Any]) -> dict[str, Any]:
    """The share inside the 50% and 90% areas at each lead, with intervals."""
    return {
        "cases": group["cases"],
        "buoys": group["buoys"],
        "leads": {
            str(h): {
                "inside50": _interval(group[str(h)]["coverage50"], 4),
                "inside90": _interval(group[str(h)]["coverage90"], 4),
            }
            for h in LEADS
        },
    }


def build(model: dict[str, Any], physics: dict[str, Any], replay: dict[str, Any]) -> dict[str, Any]:
    """Everything the page draws, from model_test, physics_test_coverage and replay_check."""
    if model["split"] != "test":
        raise ValueError("the page shows test results only")
    scored = model["groups"]["all"]["has_past"]
    found = model["found"]["all"]["has_past"]
    methods = [
        {
            "id": name,
            "areaKm2": {
                str(h): _interval(scored["methods"][key][str(h)]["area_km2"], 4) for h in LEADS
            },
            "found": {str(h): _interval(found[key][str(h)], 4) for h in LEADS},
        }
        for name, key in METHODS
    ]
    no_track = next(c for c in model["gate"]["conditions"] if c["model"] == "no_track")
    return {
        "modelsCommit": model["models_commit"],
        "cases": scored["cases"],
        "buoys": scored["buoys"],
        "foundKm2": model["found_km2"],
        "methods": methods,
        "calibration": {
            "ai": _coverage(model["coverage"]["with_track"]["all"]),
            "aiUndrogued": _coverage(model["coverage"]["with_track"]["undrogued"]),
            "physics": _coverage(physics["all"]),
        },
        "noTrack": {
            "cases": no_track["cases"],
            "areaKm2": round(no_track["area_km2"], 4),
            "physicsAreaKm2": round(no_track["reference_area_km2"], 4),
            "differenceKm2": _interval(no_track["difference"], 4),
            "passed": no_track["passed"],
        },
        "replay": {
            "cases": replay["cases"],
            "buoys": replay["buoys"],
            "passed": replay["passed"],
            "leads": {
                str(h): {
                    "inside90": _interval(replay["leads"][str(h)]["inside90"], 4),
                    "expected90": round(replay["leads"][str(h)]["expected90"], 4),
                }
                for h in LEADS
            },
        },
    }
