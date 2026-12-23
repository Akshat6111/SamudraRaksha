"""Step 1.6: score the frozen models on the test cases, once.

Run from the repo root:
    python ml/05_evaluate.py --split validation   # rehearsal, writes nothing to docs
    python ml/05_evaluate.py --split test         # the one real run
The test run refuses to start if its result file exists (``--force`` overrides) or if the
models differ from the committed ones. Writes data/model_test.json, data/model_errors.parquet
and the model section of docs/EVALUATION.md.
"""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd
from baseline_report import write_section
from buoys import distance_km
from case_drift import drift_errors, model_correction
from check_forcing import glorys_cube, wind_cube
from ensemble import PARTICLES, particle_scores
from model_report import END, START, render
from scoring import area_km2, ratio_interval, score
from sim.correction import load
from sim.drift import HOURS, persist
from training_data import add_past, deep_cube

ML = Path(__file__).parent
DATA = ML / "data"
MODELS = ML.parent / "api" / "models"
EVALUATION = ML.parent / "docs" / "EVALUATION.md"
SAMPLE = 2000  # cases drifted with real particles; every case would take hours
FOUND_KM2 = (1000, 2000, 5000, 10000)
GATE_HOURS = 48
METHODS = ("circle", "current", "windage", "windage_drogue", "no_track")
PAST_METHODS = (*METHODS, "persistence", "with_track")


def frozen_commit() -> str:
    """The commit holding the models; raises if the files on disk differ from it."""
    root = ML.parent
    changed = subprocess.check_output(
        ["git", "status", "--porcelain", "--", "api/models"], cwd=root, text=True
    )
    if changed.strip():
        raise SystemExit(f"Commit the models before the test run:\n{changed}")
    command = ["git", "log", "-1", "--format=%h", "--", "api/models"]
    return subprocess.check_output(command, cwd=root, text=True).strip()


def reference_errors(cubes: tuple, cases: pd.DataFrame, windage: dict, split: str) -> pd.DataFrame:
    """Errors of the Step 1.5 methods, checked against a fresh run of 3b."""
    fresh = drift_errors(*cubes, cases, windage, None, "windage_drogue")
    if split == "test":
        saved = pd.read_parquet(DATA / "baseline_errors.parquet").set_index("case_id")
        saved = saved.loc[cases["case_id"]].reset_index()
        for h in HOURS:
            column = f"windage_drogue_{h}"
            np.testing.assert_allclose(saved[column], fresh[column], atol=1e-6, err_msg=column)
        return saved
    # the rehearsal has no saved file, so the other methods are filled in here
    out = fresh.assign(id=cases["id"])
    none, one = (dict.fromkeys(("drogued", "undrogued"), v) for v in (0.0, windage["one"]))
    for name, fraction in (("current", none), ("windage", one)):
        out = out.join(drift_errors(*cubes, cases, fraction, None, name))
    past = persist(*(cases[c].to_numpy() for c in ("lat0", "lon0", "lat_past", "lon_past")))
    for h in HOURS:
        truth = cases[f"lat{h}"].to_numpy(), cases[f"lon{h}"].to_numpy()
        out[f"circle_{h}"] = distance_km(cases["lat0"], cases["lon0"], *truth)
        out[f"persistence_{h}"] = distance_km(*past[h], *truth)
    return out


def groups(cases: pd.DataFrame) -> dict[str, np.ndarray]:
    """The case groups every number is shown for."""
    return {
        "all": np.ones(len(cases), dtype=bool),
        "undrogued": ~cases["drogued"].to_numpy(),
        "demo_box": cases["in_demo_box"].to_numpy(),
    }


def found(errors: pd.DataFrame, methods: tuple[str, ...]) -> dict:
    """Share of cases whose buoy lies within each search area."""
    out = {}
    for m in methods:
        out[m] = {
            str(h): [float((area_km2(errors[f"{m}_{h}"]) <= a).mean()) for a in FOUND_KM2]
            for h in HOURS
        }
    return out


def coverage(scores: pd.DataFrame, buoy: np.ndarray) -> dict:
    """Coverage of the particle ellipses, with buoy-bootstrap intervals, and their size."""
    out: dict = {"cases": len(scores), "buoys": int(len(np.unique(buoy)))}
    for h in HOURS:
        row = {}
        for p in (50, 90):
            inside = scores[f"in{p}_{h}"].to_numpy(dtype=float)
            low, high = ratio_interval(buoy, inside, np.ones(len(inside)))
            row[f"coverage{p}"] = [float(inside.mean()), low, high]
            row[f"median_area{p}_km2"] = float(scores[f"area{p}_{h}"].median())
        out[str(h)] = row
    return out


def gate(results: dict) -> dict:
    """The three Gate 1 conditions: the interval of AI - baseline must lie below 0."""
    checks = (
        ("no_track", "windage_drogue", "all_cases"),
        ("with_track", "windage_drogue", "has_past"),
        ("with_track", "persistence", "has_past"),
    )
    out = []
    for ai, reference, part in checks:
        scores = results["groups"]["all"][part]
        difference = scores["differences"][reference][ai][str(GATE_HOURS)]
        out.append(
            {
                "model": ai,
                "reference": reference,
                "cases": scores["cases"],
                "area_km2": scores["methods"][ai][str(GATE_HOURS)]["area_km2"][0],
                "reference_area_km2": scores["methods"][reference][str(GATE_HOURS)]["area_km2"][0],
                "difference": difference,
                "passed": difference[2] < 0,
            }
        )
    return {"hours": GATE_HOURS, "conditions": out}


def evaluate(split: str) -> dict:
    """Drift the split's cases with the frozen models and score everything."""
    cases = pd.read_parquet(DATA / "cases.parquet")
    cases = cases[cases["split"] == split].reset_index(drop=True)
    settings = json.loads((MODELS / "settings.json").read_text())
    windage = settings["windage"]
    cubes = glorys_cube(), wind_cube(), deep_cube()
    cases = add_past(cases, cubes[0], cubes[1], windage)
    known = cases[cases["has_past"]]

    print(f"{split}: {len(cases):,} cases; baselines ...", flush=True)
    errors = reference_errors(cubes, cases, windage, split)
    factories, subsets = {}, {"no_track": cases, "with_track": known}
    for kind, model in settings["models"].items():
        print(f"drifting {kind} ...", flush=True)
        factories[kind] = model_correction(load(MODELS, kind), tuple(model["features"]))
        got = drift_errors(*cubes, subsets[kind], windage, factories[kind], kind)
        errors = errors.join(got.set_axis(subsets[kind].index))

    results: dict = {"split": split, "found_km2": FOUND_KM2, "particles": PARTICLES}
    results["groups"], results["found"], results["coverage"] = {}, {}, {}
    for name, mask in groups(cases).items():
        rows = errors[mask]
        with_past = errors[mask & cases["has_past"].to_numpy()]
        print(f"bootstrap: {name} ...", flush=True)
        results["groups"][name] = {
            "all_cases": score(rows, METHODS, HOURS, ("windage_drogue",)),
            "has_past": score(with_past, PAST_METHODS, HOURS, ("windage_drogue", "persistence")),
        }
        results["found"][name] = {
            "all_cases": found(rows, METHODS),
            "has_past": found(with_past, PAST_METHODS),
        }

    for kind, model in settings["models"].items():
        sample = subsets[kind].sample(min(SAMPLE, len(subsets[kind])), random_state=0)
        sample = sample.sort_values("t0").reset_index(drop=True)
        print(f"particles: {kind} ({len(sample):,} cases) ...", flush=True)
        scores = particle_scores(cubes, sample, windage, factories[kind], **_noise(model))
        results["coverage"][kind] = {
            name: coverage(scores[mask], sample["id"].to_numpy()[mask])
            for name, mask in groups(sample).items()
        }
    results["gate"] = gate(results)
    if split == "test":
        errors.to_parquet(DATA / "model_errors.parquet", index=False)
    return results


def _noise(model: dict) -> dict:
    return {"sigma": model["noise"]["sigma"], "tau_h": model["noise"]["tau_h"]}


def main() -> None:
    """Run the rehearsal or the one real evaluation."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--split", choices=("validation", "test"), required=True)
    parser.add_argument("--force", action="store_true", help="overwrite an earlier test result")
    args = parser.parse_args()
    out = DATA / ("model_test.json" if args.split == "test" else "model_rehearsal.json")
    commit = None
    if args.split == "test":
        if out.exists() and not args.force:
            raise SystemExit(f"{out} exists: the test split has already been used.")
        commit = frozen_commit()
    results = evaluate(args.split) | {"models_commit": commit}
    out.write_text(json.dumps(results, indent=2))
    section = render(results)
    if args.split == "test":
        write_section(EVALUATION, section, START, END)
    else:
        (DATA / "model_rehearsal.md").write_text(section, encoding="utf-8")
    for c in results["gate"]["conditions"]:
        print(
            f"{c['model']} vs {c['reference']}: {c['area_km2']:,.0f} vs "
            f"{c['reference_area_km2']:,.0f} km2, difference "
            f"{[round(v) for v in c['difference']]} -> {'PASS' if c['passed'] else 'FAIL'}"
        )
    print("done", flush=True)


if __name__ == "__main__":
    main()
