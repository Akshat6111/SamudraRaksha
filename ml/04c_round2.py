"""Step 1.6, second round for the no-track model: Stokes drift, smoother target, coast and depth.

Run from the repo root after ml/04_train.py, ml/geography.py and the Stokes download:
    python ml/04c_round2.py
Every try and its pass rule were fixed before the first one ran. The test split is never
loaded. Writes data/round2.json and, if anything is kept, the new no-track model.
"""

import json
from pathlib import Path

import pandas as pd
from check_forcing import glorys_cube, wind_cube
from geography import Shore
from model import save
from selection import Trials, area48, earns_its_place
from sim.features import LIVE_SOURCES, SHORE, STOKES
from training_data import (
    add_extras,
    add_past,
    deep_cube,
    fit_cases,
    fit_rows,
    sample_rows,
    stokes_cube,
    usable,
)

ML = Path(__file__).parent
DATA = ML / "data"
MODELS = ML.parent / "api" / "models"
RESULTS = DATA / "round2.json"
SMOOTH_H = (6, 12)


def main() -> None:
    """Rebuild the current no-track model, try each change in turn and keep what passes."""
    cases = fit_cases(pd.read_parquet(DATA / "cases.parquet"))  # the test split is dropped here
    settings = json.loads((MODELS / "settings.json").read_text())
    windage, current = settings["windage"], settings["models"]["no_track"]
    cubes = glorys_cube(), wind_cube(), deep_cube()
    stokes, shore = stokes_cube(), Shore.load()

    print("sampling forcing at the buoy rows ...", flush=True)
    rows = fit_rows(pd.read_parquet(DATA / "buoys_clean.parquet"), cases)
    table = usable(add_extras(sample_rows(rows, *cubes), stokes, shore))
    cases = add_past(cases, cubes[0], cubes[1], windage)
    validation = cases[cases["split"] == "validation"].reset_index(drop=True)

    log: list = []
    trials = Trials(
        "no_track", table, validation, cubes, windage, log, RESULTS, stokes=stokes, shore=shore
    )
    start, params = tuple(current["features"]), current["params"]
    best = trials.run(start, params, "start")

    def attempt(names: tuple[str, ...], why: str, smooth_h: int) -> dict:
        trial = trials.run(names, params, why, smooth_h)
        kept = earns_its_place(trial, best)
        print(f"  {why}: {'kept' if kept else 'dropped'}", flush=True)
        trial["kept"] = log[-1]["kept"] = kept
        return trial if kept else best

    best = attempt((*best["features"], *STOKES), "add Stokes drift", 0)
    for hours in SMOOTH_H:
        best = attempt(tuple(best["features"]), f"smooth target {hours} h", hours)
    best = attempt((*best["features"], *SHORE), "add coast and depth", best["smooth_h"])

    changed = tuple(best["features"]) != start or best["smooth_h"] != 0
    if changed:
        save(best["boosters"], MODELS, "no_track")
        settings["models"]["no_track"] = {
            "features": best["features"],
            "params": params,
            "smooth_h": best["smooth_h"],
        }
        for name in best["features"]:
            settings["live_sources"][name] = LIVE_SOURCES[name]
        (MODELS / "settings.json").write_text(json.dumps(settings, indent=2) + "\n", newline="\n")
    RESULTS.write_text(json.dumps({"trials": log, "changed": changed}, indent=2))
    print(f"done: changed={changed}, 48 h all-case area {area48(best):,.0f} km²", flush=True)


if __name__ == "__main__":
    main()
