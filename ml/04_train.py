"""Step 1.6: train the correction models and choose them on the validation years.

Run from the repo root after step 1.5 and the 15 m download:  python ml/04_train.py
The test split is never loaded. Writes api/models/ and data/model_validation.json.
"""

import json
from pathlib import Path

import pandas as pd
from buoys import distance_km
from case_drift import deep_correction, drift_errors
from check_forcing import fit_windage, glorys_cube, wind_cube
from model import save
from selection import Trials, area48, areas, earns_its_place
from sim.drift import HOURS, persist
from sim.features import BASE, DEEP, ERROR, LIVE_SOURCES, PLACE, TRACK
from training_data import (
    add_past,
    deep_cube,
    fit_cases,
    fit_rows,
    sample_rows,
    track_rows,
    usable,
)

ML = Path(__file__).parent
DATA = ML / "data"
MODELS = ML.parent / "api" / "models"
RESULTS = DATA / "model_validation.json"
# fixed before any model was trained
GRID = [{"num_leaves": n, "min_data_in_leaf": m} for n in (15, 31, 63) for m in (200, 1000, 5000)]
MAX_MODEL_BYTES = 5_000_000


def baselines(cubes: tuple, cases: pd.DataFrame, windage: dict, deep_windage: float) -> dict:
    """The Step 1.5 methods and the 15 m physics baseline, on validation cases."""
    one = {"drogued": windage["one"], "undrogued": windage["one"]}
    none = {"drogued": 0.0, "undrogued": 0.0}
    runs = {
        "current": (none, None),
        "windage": (one, None),
        "windage_drogue": (windage, None),
        "deep_current": (windage, deep_correction(windage, deep_windage)),
    }
    errors = pd.concat(
        [drift_errors(*cubes, cases, w, factory, n) for n, (w, factory) in runs.items()], axis=1
    )
    past = persist(*(cases[c].to_numpy() for c in ("lat0", "lon0", "lat_past", "lon_past")))
    for h in HOURS:
        truth = cases[f"lat{h}"].to_numpy(), cases[f"lon{h}"].to_numpy()
        errors[f"circle_{h}"] = distance_km(cases["lat0"], cases["lon0"], *truth)
        errors[f"persistence_{h}"] = distance_km(*past[h], *truth)
    known = cases[cases["has_past"]]
    return {
        "all_cases": {n: areas(errors, n, cases) for n in ("circle", *runs)},
        "has_past": {n: areas(errors, n, known) for n in ("circle", *runs, "persistence")},
    }


def choose(trials: Trials, start: tuple[str, ...], optional: list[tuple[str, ...]]) -> dict:
    """Grid search on the starting features, then one feature group at a time."""
    best = min((trials.run(start, p, "grid") for p in GRID), key=area48)
    for extra in optional:
        names = (*best["features"], *extra)
        trial = trials.run(names, best["params"], f"add {extra[0].split('_')[0]}")
        if earns_its_place(trial, best):
            best = trial
    without = tuple(n for n in best["features"] if n not in PLACE)
    trial = trials.run(without, best["params"], "remove lat/lon")
    if not earns_its_place(best, trial):
        best = trial
    return best


def main() -> None:
    """Sample, train, choose and save."""
    cases = fit_cases(pd.read_parquet(DATA / "cases.parquet"))  # the test split is dropped here
    saved = json.loads((DATA / "baselines.json").read_text())
    windage = {name: v["value"] for name, v in saved["windage"].items()}
    cubes = glorys_cube(), wind_cube(), deep_cube()

    print("sampling forcing at the buoy rows ...", flush=True)
    rows = fit_rows(pd.read_parquet(DATA / "buoys_clean.parquet"), cases)
    samples = sample_rows(rows, *cubes)
    drogued_train = samples[(samples["split"] == "train") & samples["drogued"]]
    drogued_train = usable(drogued_train)
    deep_windage = fit_windage(
        drogued_train[["ve", "vn"]].to_numpy(dtype=float),
        drogued_train[["deep_u", "deep_v"]].to_numpy(dtype=float),
        drogued_train[["wind_u", "wind_v"]].to_numpy(dtype=float),
    )
    print(f"wind fraction of drogued buoys on the 15 m current: {deep_windage:.4%}", flush=True)

    cases = add_past(cases, cubes[0], cubes[1], windage)
    validation = cases[cases["split"] == "validation"].reset_index(drop=True)
    known = validation[validation["has_past"]].reset_index(drop=True)
    print(f"scoring the baselines on {len(validation):,} validation cases ...", flush=True)
    reference = baselines(cubes, validation, windage, deep_windage)

    log: list = []
    tables = {
        "no_track": (usable(samples), validation, BASE, [DEEP]),
        "with_track": (usable(track_rows(samples, cases)), known, (*BASE, *TRACK), [DEEP, ERROR]),
    }
    chosen = {}
    for kind, (table, scored, start, optional) in tables.items():
        counts = table["split"].value_counts().to_dict()
        print(f"{kind}: {counts} rows", flush=True)
        best = choose(Trials(kind, table, scored, cubes, windage, log, RESULTS), start, optional)
        sizes = save(best.pop("boosters"), MODELS, kind)
        if max(sizes) > MAX_MODEL_BYTES:
            raise SystemExit(f"{kind}: a model file is over 5 MB: {sizes}")
        chosen[kind] = best | {"bytes": sizes, "rows": counts, "cases": len(scored)}

    settings = {
        "windage": windage,
        "models": {
            kind: {"features": c["features"], "params": c["params"]} for kind, c in chosen.items()
        },
        "live_sources": {n: LIVE_SOURCES[n] for c in chosen.values() for n in c["features"]},
    }
    (MODELS / "settings.json").write_text(json.dumps(settings, indent=2) + "\n", newline="\n")
    results = {
        "deep_windage": deep_windage,
        "baselines": reference,
        "chosen": chosen,
        "trials": log,
    }
    RESULTS.write_text(json.dumps(results, indent=2))
    print("done", flush=True)


if __name__ == "__main__":
    main()
