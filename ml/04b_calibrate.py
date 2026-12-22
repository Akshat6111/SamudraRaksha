"""Step 1.6: fit the particle noise on the validation years and preview the comparisons.

Run from the repo root after ml/04_train.py:  python ml/04b_calibrate.py
The test split is never loaded. Adds the noise to api/models/settings.json and writes
data/ensemble_validation.json.
"""

import json
from pathlib import Path

import numpy as np
import pandas as pd
from buoys import distance_km
from case_drift import drift_errors, model_correction
from check_forcing import glorys_cube, wind_cube
from drift import HOURS, persist
from ensemble import PARTICLES, fit_noise, particle_scores
from features import SHORE, STOKES
from geography import Shore
from model import load
from scoring import score
from training_data import add_past, deep_cube, fit_cases, stokes_cube

ML = Path(__file__).parent
DATA = ML / "data"
MODELS = ML.parent / "api" / "models"
SAMPLE = 500  # cases drifted with real particles; all cases would take hours


def shares(scores: pd.DataFrame, mask: pd.Series) -> dict:
    """Coverage and median ellipse area of one group of cases."""
    part = scores.loc[mask[mask].index]
    return {
        str(h): {
            "cases": len(part),
            "coverage50": float(part[f"in50_{h}"].mean()),
            "coverage90": float(part[f"in90_{h}"].mean()),
            "median_area50_km2": float(part[f"area50_{h}"].median()),
            "median_area90_km2": float(part[f"area90_{h}"].median()),
        }
        for h in HOURS
    }


def main() -> None:
    """Fit the noise for both models and check it with particles."""
    cases = fit_cases(pd.read_parquet(DATA / "cases.parquet"))  # the test split is dropped here
    settings = json.loads((MODELS / "settings.json").read_text())
    windage = settings["windage"]
    cubes = glorys_cube(), wind_cube(), deep_cube()
    validation = cases[cases["split"] == "validation"].reset_index(drop=True)
    validation = add_past(validation, cubes[0], cubes[1], windage)

    errors = drift_errors(*cubes, validation, windage, None, "windage_drogue")
    past = persist(*(validation[c].to_numpy() for c in ("lat0", "lon0", "lat_past", "lon_past")))
    for h in HOURS:
        truth = validation[f"lat{h}"].to_numpy(), validation[f"lon{h}"].to_numpy()
        errors[f"persistence_{h}"] = distance_km(*past[h], *truth)
    errors["id"] = validation["id"]

    results: dict = {"sample_cases": SAMPLE, "particles": PARTICLES, "models": {}}
    for kind, model in settings["models"].items():
        names = tuple(model["features"])
        stokes = stokes_cube() if set(STOKES) & set(names) else None
        shore = Shore.load() if set(SHORE) & set(names) else None
        factory = model_correction(load(MODELS, kind), names, stokes, shore)
        scored = validation if kind == "no_track" else validation[validation["has_past"]]
        scored = scored.reset_index(drop=True)
        mine = errors if kind == "no_track" else errors[validation["has_past"]]
        mine = mine.reset_index(drop=True)
        ai = drift_errors(*cubes, scored, windage, factory, "ai")
        mine = mine.join(ai)

        fitted = fit_noise({h: ai[f"ai_{h}"].to_numpy() for h in HOURS})
        sample = scored.sample(SAMPLE, random_state=0).sort_values("t0").reset_index(drop=True)
        sigma, tau = fitted["sigma"], fitted["tau_h"]
        first = particle_scores(cubes, sample, windage, factory, sigma, tau)
        everyone = pd.Series(True, index=sample.index)
        covered = np.mean([first[f"in90_{h}"].mean() for h in HOURS])
        print(
            f"{kind}: tau {tau} h, sigma {sigma}: particle 90% coverage {covered:.3f}", flush=True
        )
        # particles also spread with the flow, so rescale sigma once if coverage is off
        if abs(covered - 0.9) > 0.02:
            radius = np.concatenate(
                [np.log(1 - first[f"in90_{h}"].mean().clip(0.01, 0.99)) for h in HOURS], axis=None
            )
            sigma = round(float(sigma * np.sqrt(np.log(0.1) / radius.mean())), 3)
            first = particle_scores(cubes, sample, windage, factory, sigma, tau)
            covered = np.mean([first[f"in90_{h}"].mean() for h in HOURS])
            print(f"{kind}: rescaled sigma {sigma}: 90% coverage {covered:.3f}", flush=True)

        groups = {
            "undrogued": ~sample["drogued"],
            "all": everyone,
            "demo_box": sample["in_demo_box"],
        }
        methods = ["ai", "windage_drogue"] + (["persistence"] if kind == "with_track" else [])
        compared = {}
        for group, mask in (("all", slice(None)), ("undrogued", ~scored["drogued"].to_numpy())):
            compared[group] = score(mine[mask], methods, HOURS, methods[1:])["differences"]
        results["models"][kind] = {
            "noise": {"sigma": sigma, "tau_h": tau},
            "single_path_fit": fitted["by_tau"],
            "particles": {g: shares(first, m) for g, m in groups.items()},
            "differences_median_area_km2": compared,
        }
        model["noise"] = {"sigma": sigma, "tau_h": tau}
        (DATA / "ensemble_validation.json").write_text(json.dumps(results, indent=2))

    (MODELS / "settings.json").write_text(json.dumps(settings, indent=2) + "\n", newline="\n")
    print("done", flush=True)


if __name__ == "__main__":
    main()
