"""Step 1.7: does the with-track AI still help when the wind push is a boat's?

Run from the repo root after step 1.6:  python ml/06_boat_leeway.py
No public data has real boat drift, so there are two indirect tests on the validation years
(the test split is never loaded):
  A  train on drogued buoys only, apply to undrogued ones, whose wind response differs
  B  semi-synthetic boats: real tracks and current errors, buoy windage swapped for leeway
The pass rule below was fixed before the first run. Writes data/boat_leeway.json and the boat
section of docs/EVALUATION.md.
"""

import json
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pandas as pd
from boat_report import write_boat_section
from buoys import distance_km
from case_drift import Factory, drift_errors, model_correction
from check_forcing import glorys_cube, wind_cube
from model import FIXED, matrix
from scoring import score
from sim.boat_drift import NO_WINDAGE, leeway_correction
from sim.correction import load
from sim.drift import HOURS, persist
from sim.leeway import BOAT_TYPES, BoatType, boat_type, draw
from synthetic_boats import model_error, sail, track_inputs, track_matrix
from training_data import (
    add_past,
    deep_cube,
    fit_cases,
    fit_rows,
    sample_rows,
    target,
    track_rows,
    usable,
)

ML = Path(__file__).parent
DATA = ML / "data"
MODELS = ML.parent / "api" / "models"
RESULT = DATA / "boat_leeway.json"
GATE_HOURS = "48"
MIN_GAIN = 0.02  # the raw inputs replace the buoy-equivalent ones only if this much better
REFERENCES = ("physics", "persistence")
VARIANTS = ("equivalent", "raw", "unchanged")
MODES = {"mean": False, "random": True}  # average coefficients, or each boat its own
INPUTS = ["past_u", "past_v", "err_u", "err_v"]


def with_leeway(kind: BoatType, ai: Factory | None) -> Factory:
    """The boat's average downwind leeway, plus a model's correction if given."""

    def for_cases(cases: pd.DataFrame, deep):  # noqa: ANN001, ANN202
        mean = draw(kind, len(cases), np.random.default_rng(0), spread=False)
        base = None if ai is None else ai(cases, deep)
        return leeway_correction(mean, cases["t0"].to_numpy(), base=base)

    return for_cases


def persistence_errors(cases: pd.DataFrame) -> pd.DataFrame:
    """Error (km) of keeping the last day's velocity."""
    past = persist(*(cases[c].to_numpy() for c in ("lat0", "lon0", "lat_past", "lon_past")))
    return pd.DataFrame(
        {
            f"persistence_{h}": distance_km(
                *past[h], cases[f"lat{h}"].to_numpy(), cases[f"lon{h}"].to_numpy()
            )
            for h in HOURS
        },
        index=cases.index,
    )


def beats(scores: dict, method: str) -> bool:
    """Whether the 95% interval of method - reference lies below 0 for every reference."""
    return all(scores["differences"][r][method][GATE_HOURS][2] < 0 for r in REFERENCES)


def test_a(cubes: tuple, table: pd.DataFrame, cases: pd.DataFrame, settings: dict) -> dict:
    """Model trained on drogued buoys, scored on undrogued ones."""
    windage = settings["windage"]
    model = settings["models"]["with_track"]
    names = tuple(model["features"])
    shipped = load(MODELS, "with_track")
    rows = table[(table["split"] == "train") & table["drogued"]]
    features, targets = matrix(names, rows), target(rows, windage)
    drogued_only = [
        lgb.train(
            FIXED | model["params"],
            lgb.Dataset(features, targets[:, i], feature_name=list(names)),
            num_boost_round=booster.num_trees(),
        )
        for i, booster in enumerate(shipped)
    ]
    errors = persistence_errors(cases).assign(id=cases["id"])
    runs = {"physics": None, "ai": drogued_only, "shipped_model": shipped}
    for name, boosters in runs.items():
        factory = None if boosters is None else model_correction(boosters, names)
        errors = errors.join(drift_errors(*cubes, cases, windage, factory, name))
    scores = score(errors, ("physics", "persistence", "ai", "shipped_model"), HOURS, REFERENCES)
    return {"training_rows": len(rows), "scores": scores, "passed": beats(scores, "ai")}


def test_b(cubes: tuple, cases: pd.DataFrame, settings: dict, bounds: pd.DataFrame) -> dict:
    """Every method on semi-synthetic boats of each type."""
    current, wind, _ = cubes
    windage = settings["windage"]["undrogued"]
    lat, lon = track_matrix(pd.read_parquet(DATA / "buoys_clean.parquet"), cases)
    complete = np.isfinite(lat).all(axis=1)
    cases, lat, lon = cases[complete].reset_index(drop=True), lat[complete], lon[complete]
    error = model_error(current, wind, lat, lon, cases["t0"].to_numpy(), windage)
    ai = model_correction(
        load(MODELS, "with_track"), tuple(settings["models"]["with_track"]["features"])
    )
    out: dict = {"cases": len(cases), "dropped_cases": int((~complete).sum()), "boats": {}}
    for seed, name in enumerate(BOAT_TYPES):
        kind = boat_type(name)
        out["boats"][name] = {}
        for mode, spread in MODES.items():
            print(f"{name}, {mode} ...", flush=True)
            boats = sail(current, wind, cases, lat[:, 0], lon[:, 0], error, kind, spread, seed)
            inputs = track_inputs(current, wind, boats, kind, windage)
            errors = persistence_errors(boats).assign(id=boats["id"])
            physics = drift_errors(*cubes, boats, NO_WINDAGE, with_leeway(kind, None), "physics")
            errors = errors.join(physics)
            outside = {}
            for variant in VARIANTS:
                seen = boats.assign(**dict(zip(INPUTS, inputs[variant].T, strict=True)))
                got = drift_errors(*cubes, seen, NO_WINDAGE, with_leeway(kind, ai), variant)
                errors = errors.join(got)
                beyond = (seen[INPUTS] < bounds.loc["min"]) | (seen[INPUTS] > bounds.loc["max"])
                outside[variant] = float(beyond.any(axis=1).mean())
            methods = ("physics", "persistence", *VARIANTS)
            out["boats"][name][mode] = {
                "scores": score(errors, methods, HOURS, REFERENCES),
                "outside_training_range": outside,
            }
    return out


def choose_inputs(boats: dict) -> str:
    """Buoy-equivalent unless raw gives areas at least ``MIN_GAIN`` smaller, over the types."""
    typical = {
        v: np.exp(
            np.mean(
                [
                    np.log(b["random"]["scores"]["methods"][v][GATE_HOURS]["area_km2"][0])
                    for b in boats.values()
                ]
            )
        )
        for v in ("equivalent", "raw")
    }
    return "raw" if typical["raw"] <= (1 - MIN_GAIN) * typical["equivalent"] else "equivalent"


def main() -> None:
    """Run both tests and apply the rule."""
    cases = fit_cases(pd.read_parquet(DATA / "cases.parquet"))  # the test split is dropped here
    settings = json.loads((MODELS / "settings.json").read_text())
    windage = settings["windage"]
    cubes = glorys_cube(), wind_cube(), deep_cube()
    print("building the training rows ...", flush=True)
    rows = fit_rows(pd.read_parquet(DATA / "buoys_clean.parquet"), cases)
    samples = sample_rows(rows, *cubes)
    cases = add_past(cases, cubes[0], cubes[1], windage)
    table = usable(track_rows(samples, cases))
    bounds = table.loc[table["split"] == "train", INPUTS].agg(["min", "max"])
    undrogued = cases[(cases["split"] == "validation") & ~cases["drogued"] & cases["has_past"]]
    undrogued = undrogued.reset_index(drop=True)

    print(f"test A on {len(undrogued):,} cases ...", flush=True)
    results: dict = {"test_a": test_a(cubes, table, undrogued, settings)}
    results["test_b"] = test_b(cubes, undrogued, settings, bounds)
    chosen = choose_inputs(results["test_b"]["boats"])
    by_boat = {
        name: beats(b["random"]["scores"], chosen) for name, b in results["test_b"]["boats"].items()
    }
    results["rule"] = {
        "inputs": chosen,
        "test_a_passed": results["test_a"]["passed"],
        "test_b_passed": by_boat,
        "use_ai_for_boats": results["test_a"]["passed"] and all(by_boat.values()),
    }
    RESULT.write_text(json.dumps(results, indent=2))
    write_boat_section()
    print(json.dumps(results["rule"], indent=2))
    print("done", flush=True)


if __name__ == "__main__":
    main()
