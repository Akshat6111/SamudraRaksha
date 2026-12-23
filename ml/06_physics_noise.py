"""Step 1.7: the particle noise for physics-only drift, the product's default mode.

Run from the repo root:
    python ml/06_physics_noise.py                   # fit on validation, save to settings.json
    python ml/06_physics_noise.py --test-coverage   # one check on the test buoys, report only
The noise is the error of current + wind on undrogued buoys, the closest thing to a boat in the
data. A boat's leeway spread is added on top of it, so boat areas may be a little too large.
"""

import argparse
import json
import subprocess
from pathlib import Path

import pandas as pd
from case_drift import drift_errors
from check_forcing import glorys_cube, wind_cube
from ensemble import calibrate, fit_noise, particle_scores
from scoring import ratio_interval
from sim.drift import HOURS
from training_data import deep_cube

ML = Path(__file__).parent
DATA = ML / "data"
SETTINGS = ML.parent / "api" / "models" / "settings.json"
SAMPLE = 500  # as for the AI noise in 04b
TEST_SAMPLE = 2000  # as for the AI coverage in 05
FITTED_ON = "undrogued validation cases"
TEST_RESULT = DATA / "physics_test_coverage.json"


def take(cases: pd.DataFrame, n: int) -> pd.DataFrame:
    """A fixed random sample, in time order."""
    return cases.sample(min(n, len(cases)), random_state=0).sort_values("t0").reset_index(drop=True)


def coverage(scores: pd.DataFrame, cases: pd.DataFrame) -> dict:
    """Coverage with buoy-bootstrap intervals, and median areas."""
    out: dict = {"cases": len(cases), "buoys": int(cases["id"].nunique())}
    for h in HOURS:
        row = {}
        for p in (50, 90):
            inside = scores[f"in{p}_{h}"].to_numpy(dtype=float)
            low, high = ratio_interval(cases["id"].to_numpy(), inside, inside * 0 + 1)
            row[f"coverage{p}"] = [float(inside.mean()), low, high]
            row[f"median_area{p}_km2"] = float(scores[f"area{p}_{h}"].median())
        out[str(h)] = row
    return out


def fit(cubes: tuple, cases: pd.DataFrame, windage: dict) -> dict:
    """Noise fitted on validation: undrogued (used) and all cases (for comparison)."""
    validation = cases[cases["split"] == "validation"].reset_index(drop=True)
    out = {}
    for name, part in (("undrogued", validation[~validation["drogued"]]), ("all", validation)):
        part = part.reset_index(drop=True)
        errors = drift_errors(*cubes, part, windage, None, "physics")
        fitted = fit_noise({h: errors[f"physics_{h}"].to_numpy() for h in HOURS})
        sample = take(part, SAMPLE)
        print(f"{name} ({len(part):,} cases):", flush=True)
        sigma, scores = calibrate(cubes, sample, windage, None, fitted)
        out[name] = {"sigma": sigma, "tau_h": fitted["tau_h"]} | coverage(scores, sample)
    return out


def test_coverage(cubes: tuple, cases: pd.DataFrame, windage: dict, noise: dict) -> dict:
    """Coverage of the frozen physics noise on the test buoys."""
    test = cases[cases["split"] == "test"].reset_index(drop=True)
    out = {}
    for name, part in (("all", test), ("undrogued", test[~test["drogued"]])):
        sample = take(part, TEST_SAMPLE)
        scores = particle_scores(cubes, sample, windage, None, **noise)
        out[name] = coverage(scores, sample)
    return out


def main() -> None:
    """Fit the noise, or check it once on the test split."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--test-coverage", action="store_true")
    parser.add_argument("--force", action="store_true", help="overwrite an earlier test result")
    args = parser.parse_args()
    cases = pd.read_parquet(DATA / "cases.parquet")
    settings = json.loads(SETTINGS.read_text())
    cubes = glorys_cube(), wind_cube(), deep_cube()
    if args.test_coverage:
        if TEST_RESULT.exists() and not args.force:
            raise SystemExit(f"{TEST_RESULT} exists: this check has already been run.")
        root = ML.parent
        changed = ["git", "status", "--porcelain", "--", "api/models"]
        if subprocess.check_output(changed, cwd=root, text=True).strip():
            raise SystemExit("Commit api/models before the test run.")
        noise = settings["physics"]["noise"]
        results = test_coverage(cubes, cases, settings["windage"], noise) | {"noise": noise}
        TEST_RESULT.write_text(json.dumps(results, indent=2))
        print(json.dumps(results, indent=2))
        return
    results = fit(cubes, cases[cases["split"] != "test"], settings["windage"])
    (DATA / "physics_noise.json").write_text(json.dumps(results, indent=2))
    used = results["undrogued"]
    noise = {"sigma": used["sigma"], "tau_h": used["tau_h"]}
    settings["physics"] = {"noise": noise, "fitted_on": FITTED_ON}
    SETTINGS.write_text(json.dumps(settings, indent=2) + "\n", newline="\n")
    print(json.dumps(results, indent=2))
    print("done", flush=True)


if __name__ == "__main__":
    main()
