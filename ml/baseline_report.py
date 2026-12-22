"""Turn the Step 1.5 numbers into the tables of docs/EVALUATION.md."""

from pathlib import Path

START = "<!-- baselines:start -->"
END = "<!-- baselines:end -->"
HOURS = ("24", "48", "72")
NAMES = {
    "circle": "1. Circle (stays at start)",
    "current": "2. Current only",
    "windage": "3a. Current + windage",
    "windage_drogue": "3b. Current + windage by drogue state",
    "persistence": "4. Persistence",
    "no_track": "AI, no track",
    "with_track": "AI, with track",
}
GROUPS = {
    "all": "All test cases",
    "undrogued": "Undrogued at start",
    "demo_box": "Start inside the demo box",
}
SETS = {"all_cases": "all cases", "has_past": "cases with a 24 h past track"}


def cell(value: list[float], digits: int = 0) -> str:
    """``value (low to high)``."""
    point, low, high = (f"{v:,.{digits}f}" for v in value)
    return f"{point} ({low} to {high})"


def table(head: list[str], rows: list[list[str]]) -> str:
    """A markdown table."""
    lines = [head, ["---"] * len(head), *rows]
    return "\n".join("| " + " | ".join(line) + " |" for line in lines)


def method_table(scores: dict) -> str:
    """Error and area of every method at every horizon."""
    rows = [
        [
            NAMES[method],
            f"{h} h",
            cell(by_hour[h]["error_km"], 1),
            cell(by_hour[h]["area_km2"]),
            cell(by_hour[h]["area90_km2"]),
        ]
        for method, by_hour in scores["methods"].items()
        for h in HOURS
    ]
    head = ["Method", "Lead", "Median error, km", "Median area, km²", "90th pct area, km²"]
    return table(head, rows)


def difference_table(group: dict) -> str:
    """Paired differences of median area; persistence only where a past track exists."""
    rows = []
    for part, scores in group.items():
        for reference, methods in scores["differences"].items():
            for method, by_hour in methods.items():
                if (part == "has_past") != (method == "persistence"):
                    continue
                if reference == "windage" or method != "windage":
                    label = f"{NAMES[method]} − {reference_name(reference)}"
                    rows.append([label, *(cell(by_hour[h]) for h in HOURS)])
    return table(["Method − reference", *(f"{h} h" for h in HOURS)], rows)


def reference_name(method: str) -> str:
    """Short label of a windage baseline."""
    return NAMES[method].split(".")[0]


def gate_text(gate: dict) -> str:
    """The Gate 1 bar in words."""
    bar, past = reference_name(gate["bar_method"]), reference_name(gate["past_bar_method"])
    lines = [
        f"- On all test cases the bar is **{bar}**: median area "
        f"{gate['bar_area_km2']:,.0f} km² at {gate['hours']} h.",
        f"- On cases with a past track, persistence needs {gate['persistence_area_km2']:,.0f} km² "
        f"and {past} needs {gate['past_bar_area_km2']:,.0f} km² (difference "
        f"{cell(gate['persistence_minus_past_bar'])}).",
    ]
    if gate["persistence_beats_windage"]:
        lines.append("- Persistence is better, so **the AI must also beat persistence** there.")
    else:
        lines.append("- Persistence is not better, so it adds no condition to Gate 1.")
    return "\n".join(lines)


def render(results: dict) -> str:
    """The whole section, between its markers."""
    windage = results["windage"]
    fit_rows = [
        [
            name,
            f"{100 * v['value']:.2f}% ({100 * v['ci'][0]:.2f} to {100 * v['ci'][1]:.2f})",
            f"{v['rows']:,}",
            str(v["buoys"]),
        ]
        for name, v in windage.items()
    ]
    step = results["step_check"]
    edges = results["edges"]
    total = results["groups"]["all"]["all_cases"]["cases"]
    parts = [
        START,
        "## Step 1.5: baselines on the test split (2019–2021)",
        "Written by `python ml/03_baselines.py`; do not edit by hand. Truth is NOAA drifting "
        "buoys, not missing boats. Currents are GLORYS daily means (no tides) and the forcing is "
        "historical, so live forecasts will do worse. Area = π × error², the circle searched "
        "outward from the forecast until the buoy is reached. Brackets are 95% intervals from "
        "resampling whole buoys.",
        "**Wind fraction fitted on train buoys**",
        table(["Fit", "Wind fraction (95%)", "Buoy-hours", "Buoys"], fit_rows),
        f"**Checks:** of {total:,} test cases, {edges['left_box']:,} had a path leave the stored "
        f"forcing box and {edges['touched_land']:,} had a path cross land (no beaching rule). "
        f"A 10-minute step instead of 1 h moves the 48 h position by {step['median_km']:.3f} km "
        f"(median of {step['cases']} cases, largest {step['max_km']:.2f} km).",
        "### Gate 1 bar",
        gate_text(results["gate"]),
    ]
    for name, group in results["groups"].items():
        for part, scores in group.items():
            parts.append(
                f"### {GROUPS[name]}, {SETS[part]}: {scores['cases']:,} cases, "
                f"{scores['buoys']} buoys"
            )
            parts.append(method_table(scores))
        parts.append(f"**{GROUPS[name]}: paired differences of median area, km²** (negative = "
                     "smaller search area than the reference)")  # fmt: skip
        parts.append(difference_table(group))
    parts.append(END)
    return "\n\n".join(parts)


def write_section(path: Path, section: str, start: str = START, end: str = END) -> None:
    """Replace the marked section of ``path``, or add it at the end."""
    text = path.read_text(encoding="utf-8")
    if start in text:
        before, rest = text.split(start, 1)
        text = before + section + rest.split(end, 1)[1]
    else:
        text = f"{text.rstrip()}\n\n{section}\n"
    path.write_text(text, encoding="utf-8", newline="\n")
