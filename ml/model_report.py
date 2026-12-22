"""Turn the Step 1.6 numbers into the tables of docs/EVALUATION.md."""

from baseline_report import GROUPS, HOURS, NAMES, SETS, cell, method_table, table

START = "<!-- models:start -->"
END = "<!-- models:end -->"


def gate_table(gate: dict) -> str:
    """Pass or fail for each Gate 1 condition."""
    rows = [
        [
            f"{NAMES[c['model']]} beats {NAMES[c['reference']]}",
            f"{c['cases']:,}",
            f"{c['area_km2']:,.0f}",
            f"{c['reference_area_km2']:,.0f}",
            cell(c["difference"]),
            "**pass**" if c["passed"] else "**fail**",
        ]
        for c in gate["conditions"]
    ]
    head = ["Condition", "Cases", "AI, km²", "Baseline, km²", "Difference (95%)", "Result"]
    return table(head, rows)


def difference_table(group: dict) -> str:
    """Each AI model against its baselines."""
    rows = []
    for part, model, references in (
        ("all_cases", "no_track", ("windage_drogue",)),
        ("has_past", "with_track", ("windage_drogue", "persistence")),
    ):
        for reference in references:
            by_hour = group[part]["differences"][reference][model]
            label = f"{NAMES[model]} − {NAMES[reference]}"
            rows.append([label, *(cell(by_hour[h]) for h in HOURS)])
    return table(["Method − reference", *(f"{h} h" for h in HOURS)], rows)


def found_table(found: dict, areas: list[int]) -> str:
    """Share of cases found within each search area."""
    rows = [
        [NAMES[m], f"{h} h", *(f"{100 * share:.0f}%" for share in by_hour[h])]
        for m, by_hour in found.items()
        for h in HOURS
    ]
    return table(["Method", "Lead", *(f"≤ {a:,} km²" for a in areas)], rows)


def coverage_table(coverage: dict) -> str:
    """How often the particle ellipses hold the buoy."""
    rows = []
    for model, by_group in coverage.items():
        for name, values in by_group.items():
            for h in HOURS:
                v = values[h]
                percent = [
                    f"{100 * v[k][0]:.0f}% ({100 * v[k][1]:.0f} to {100 * v[k][2]:.0f})"
                    for k in ("coverage50", "coverage90")
                ]
                rows.append(
                    [
                        NAMES[model],
                        GROUPS[name],
                        f"{h} h",
                        f"{values['cases']:,}",
                        percent[0],
                        f"{v['median_area50_km2']:,.0f}",
                        percent[1],
                        f"{v['median_area90_km2']:,.0f}",
                    ]
                )
    head = ["Model", "Group", "Lead", "Cases", "Inside 50% ellipse", "50% area, km²"]
    return table([*head, "Inside 90% ellipse", "90% area, km²"], rows)


def render(results: dict) -> str:
    """The whole section, between its markers."""
    split = results["split"]
    parts = [
        START,
        f"## Step 1.6: AI correction models on the {split} split",
        "Written by `python ml/05_evaluate.py`; do not edit by hand. Truth is NOAA drifting "
        "buoys, not missing boats, and boats are pushed by wind differently. The forcing is "
        "historical; live forecasts of current and wind will do worse. The with-track model "
        "learned from buoys that were drifting, so it says nothing about a boat under power. "
        "Areas and gate use one path per case without noise. Brackets are 95% intervals from "
        f"resampling whole buoys. Models from commit `{results['models_commit']}`.",
        "### Gate 1 (median area at 48 h)",
        gate_table(results["gate"]),
    ]
    for name, group in results["groups"].items():
        for part, scores in group.items():
            title = f"### {GROUPS[name]}, {SETS[part]}: "
            parts.append(title + f"{scores['cases']:,} cases, {scores['buoys']} buoys")
            parts.append(method_table(scores))
        parts.append(
            f"**{GROUPS[name]}: AI minus baseline, median area, km²** (negative = smaller)"
        )
        parts.append(difference_table(group))
    parts.append("### Share of cases found within a search area of a given size")
    for name, group in results["found"].items():
        for part, found in group.items():
            parts.append(f"**{GROUPS[name]}, {SETS[part]}**")
            parts.append(found_table(found, results["found_km2"]))
    parts.append("### Uncertainty: particle ellipses")
    parts.append(
        f"{results['particles']} particles per case on a fixed random sample of cases. The noise "
        "was fitted on the validation years, so this is its first check on unseen buoys."
    )
    parts.append(coverage_table(results["coverage"]))
    parts.append(END)
    return "\n\n".join(parts)
