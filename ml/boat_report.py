"""The boat section of docs/EVALUATION.md, built from the Step 1.7 result files.

Run from the repo root to rewrite it from whatever results exist:  python ml/boat_report.py
"""

import json
from pathlib import Path

from baseline_report import table, write_section
from sim.drift import HOURS
from sim.leeway import BOAT_TYPES

ML = Path(__file__).parent
DATA = ML / "data"
EVALUATION = ML.parent / "docs" / "EVALUATION.md"
START = "<!-- boats:start -->"
END = "<!-- boats:end -->"
NAMES = {
    "physics": "Current + leeway",
    "persistence": "Persistence",
    "equivalent": "AI, buoy-equivalent inputs",
    "raw": "AI, raw boat inputs",
    "unchanged": "AI, inputs unchanged",
    "ai": "AI trained on drogued buoys",
    "shipped_model": "AI, shipped model",
}
TEST_A_NAMES = NAMES | {"physics": "Current + buoy windage"}
MODES = {"mean": "average coefficients", "random": "own side and spread"}


def _cell(values: list[float]) -> str:
    return f"{values[0]:,.0f} ({values[1]:,.0f} to {values[2]:,.0f})"


def _method_table(scores: dict, names: dict) -> str:
    rows = [
        [names[m], *(_cell(by_hour[str(h)]["area_km2"]) for h in HOURS)]
        for m, by_hour in scores["methods"].items()
    ]
    return table(["Method", *(f"{h} h" for h in HOURS)], rows)


def _difference_table(scores: dict, methods: tuple[str, ...], names: dict) -> str:
    rows = [
        [f"{names[m]} − {names[r]}", _cell(scores["differences"][r][m]["48"])]
        for m in methods
        for r in ("physics", "persistence")
    ]
    return table(["Method − reference", "48 h, km²"], rows)


def noise_part(noise: dict) -> list[str]:
    """Physics-only noise and its validation coverage."""
    rows = []
    for name, group in noise.items():
        for h in HOURS:
            row = group[str(h)]
            rows.append(
                [
                    name,
                    f"{group['sigma']} m/s, {group['tau_h']} h",
                    f"{h} h",
                    f"{row['coverage50'][0]:.0%}",
                    f"{row['coverage90'][0]:.0%}",
                    f"{row['median_area90_km2']:,.0f}",
                ]
            )
    head = ["Fitted on", "Sigma, memory", "Lead", "In 50%", "In 90%", "90% area, km²"]
    return [
        "### Noise for physics-only drift (validation years)",
        "The product uses the undrogued fit. 500 sampled cases, 200 particles, ellipses.",
        table(head, rows),
    ]


def coverage_part(results: dict) -> list[str]:
    """The one check of the physics noise on test buoys."""
    rows = []
    for name in ("all", "undrogued"):
        group = results[name]
        for h in HOURS:
            row = group[str(h)]
            shown = [
                f"{row[f'coverage{p}'][0]:.0%} ({row[f'coverage{p}'][1]:.0%} to "
                f"{row[f'coverage{p}'][2]:.0%})"
                for p in (50, 90)
            ]
            rows.append([name, f"{h} h", *shown, f"{row['median_area90_km2']:,.0f}"])
    head = ["Test cases", "Lead", "Inside 50%", "Inside 90%", "90% area, km²"]
    return [
        "### Physics-only drift on the test buoys (one run, nothing tuned from it)",
        "Buoys with buoy windage, not boats.",
        table(head, rows),
    ]


def ai_part(results: dict) -> list[str]:
    """Tests A and B and the verdict."""
    a, b, rule = results["test_a"], results["test_b"], results["rule"]
    verdict = (
        "**passes**: boats may use the AI with 24 h of drifting fixes"
        if rule["use_ai_for_boats"]
        else "**fails**: boats use current + leeway only, even with a track"
    )
    passed = ", ".join(
        f"{name} {'pass' if ok else 'fail'}" for name, ok in rule["test_b_passed"].items()
    )
    parts = [
        "### Does the with-track AI work with boat leeway? (validation years)",
        "Rule fixed before the run: at 48 h the 95% buoy-bootstrap interval of AI − physics and "
        "of AI − persistence must lie below 0, in test A and in test B for every boat type. "
        "Neither test uses a real boat, and the validation years also helped choose the model, "
        "so both lean optimistic.",
        "Two more limits of test B: the forecast is told the right boat type, which a real case "
        "may get wrong; and the training-range check is weak, because the range is the minimum "
        "and maximum over all training rows, which extreme buoys set wide.",
        f"**Result:** test A {'pass' if rule['test_a_passed'] else 'fail'}; test B {passed}; "
        f"inputs chosen: {NAMES[rule['inputs']].removeprefix('AI, ')}. The rule {verdict}.",
        f"**Test A: trained on drogued buoys, applied to undrogued** "
        f"({a['scores']['cases']:,} cases, {a['scores']['buoys']} buoys). Median area, km²:",
        _method_table(a["scores"], TEST_A_NAMES),
        _difference_table(a["scores"], ("ai",), TEST_A_NAMES),
        f"**Test B: semi-synthetic boats** ({b['cases']:,} cases, {b['dropped_cases']} dropped "
        "for gaps). Real undrogued tracks and current errors, buoy windage swapped for leeway.",
    ]
    for name in BOAT_TYPES:
        for mode, label in MODES.items():
            run = b["boats"][name][mode]
            outside = run["outside_training_range"]
            parts += [
                f"**{name}, {label}.** Median area, km²:",
                _method_table(run["scores"], NAMES),
                _difference_table(run["scores"], (rule["inputs"],), NAMES),
                f"Cases with a track input outside the training range: "
                f"{outside[rule['inputs']]:.1%}.",
            ]
    return parts


def demo_part(demo: dict) -> list[str]:
    """Map areas of the plotted case."""
    labels = {"buoy": "Buoy", "boat": "Fishing boat", "boat_no_jibe": "Fishing boat, no jibing"}
    rows = [
        [
            labels[name],
            f"{h} h",
            f"{by_hour[str(h)]['50']:,.0f}",
            f"{by_hour[str(h)]['90']:,.0f}",
        ]
        for name, by_hour in demo["areas_km2"].items()
        for h in HOURS
    ]
    return [
        "### One case as buoy and as boat",
        f"Case `{demo['case_id']}`, {demo['particles']:,} particles, 2 km cells. "
        "One case, to show the shape; not an accuracy figure.",
        "![Buoy and fishing boat spread](img/leeway_demo.png)",
        table(["Cloud", "Lead", "50% area, km²", "90% area, km²"], rows),
    ]


def _load(name: str) -> dict | None:
    path = DATA / name
    return json.loads(path.read_text()) if path.exists() else None


def render() -> str:
    """The section from the result files that exist."""
    parts = [
        START,
        "## Step 1.7: boat leeway",
        "Written by `python ml/boat_report.py` from the results of `ml/06_physics_noise.py`, "
        "`ml/06_boat_leeway.py` and `ml/leeway_demo.py`; do not edit by hand. Boat wind push "
        "uses US Coast Guard leeway coefficients (OpenDrift's table), not measurements of "
        "Indian boats.",
    ]
    for name, build in (
        ("physics_noise.json", noise_part),
        ("physics_test_coverage.json", coverage_part),
        ("boat_leeway.json", ai_part),
        ("leeway_demo.json", demo_part),
    ):
        if (results := _load(name)) is not None:
            parts += build(results)
    return "\n\n".join([*parts, END])


def write_boat_section() -> None:
    """Put the section into docs/EVALUATION.md."""
    write_section(EVALUATION, render(), START, END)


if __name__ == "__main__":
    write_boat_section()
