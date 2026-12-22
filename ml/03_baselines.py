"""Step 1.5: score simple drift forecasts on the test cases.

Run from the repo root after step 1.4:  python ml/03_baselines.py
Writes data/baselines.json, data/baseline_errors.parquet and the table in docs/EVALUATION.md.
"""

import json
import sys
from collections.abc import Iterator
from pathlib import Path

import numpy as np
import pandas as pd
from baseline_report import render, write_section
from buoys import distance_km
from check_forcing import at, fit_windage, glorys_cube, wind_cube
from drift import HOURS, advect, persist
from forcing import Cube
from scoring import area_quantiles, buoy_draws, interval, ratio_interval

ML = Path(__file__).parent
DATA = ML / "data"
EVALUATION = ML.parent / "docs" / "EVALUATION.md"
DRIFTS = ("current", "windage", "windage_drogue")
ALL_CASE_METHODS = ("circle", *DRIFTS)  # persistence needs a past track
STEP_CHECK_CASES = 500
STEP_CHECK_MIN = 10
GATE_HOURS = 48


def months(rows: pd.DataFrame, time: str) -> Iterator[pd.DataFrame]:
    """Rows one calendar month at a time, so only that month of forcing is in memory."""
    for _, part in rows.groupby(rows[time].dt.to_period("M"), sort=True):
        yield part


def windows(current: Cube, wind: Cube, start: pd.Timestamp, end: pd.Timestamp) -> tuple[Cube, Cube]:
    """Both cubes cut to one period."""
    return current.window(start, end), wind.window(start, end)


def fit(current: Cube, wind: Cube, rows: pd.DataFrame) -> dict:
    """The wind fraction for all train rows and for each drogue state."""
    pieces = []
    for part in months(rows, "time"):
        near_current, near_wind = windows(current, wind, part["time"].min(), part["time"].max())
        pieces.append((part, at(near_current, part), at(near_wind, part)))
    rows = pd.concat([p[0] for p in pieces])
    current_uv, wind_uv = (np.vstack([p[i] for p in pieces]) for i in (1, 2))
    velocity = rows[["ve", "vn"]].to_numpy(dtype=float)
    ids, drogued = rows["id"].to_numpy(), rows["drogued"].to_numpy()

    def one(mask: np.ndarray) -> dict:
        v, c, w = velocity[mask], current_uv[mask], wind_uv[mask]
        top, bottom = ((v - c) * w).sum(axis=1), (w**2).sum(axis=1)
        return {
            "value": fit_windage(v, c, w),
            "ci": ratio_interval(ids[mask], top, bottom),
            "rows": int(mask.sum()),
            "buoys": len(np.unique(ids[mask])),
        }

    every = np.ones(len(rows), dtype=bool)
    return {"one": one(every), "drogued": one(drogued), "undrogued": one(~drogued)}


def run_drifts(
    current: Cube, wind: Cube, cases: pd.DataFrame, windage: dict
) -> tuple[pd.DataFrame, dict]:
    """Error (km) of the three water-and-wind forecasts, and how often edge rules applied."""
    errors, edges = [], {"left_box": 0, "touched_land": 0}
    for part in months(cases, "t0"):
        end = part["t0"].max() + pd.Timedelta(hours=max(HOURS))
        near_current, near_wind = windows(current, wind, part["t0"].min(), end)
        n = len(part)
        by_drogue = np.where(part["drogued"], windage["drogued"], windage["undrogued"])
        fractions = np.concatenate([np.zeros(n), np.full(n, windage["one"]), by_drogue])
        starts = (np.tile(part[c].to_numpy(), len(DRIFTS)) for c in ("lat0", "lon0", "t0"))
        got = advect(near_current, near_wind, *starts, fractions)
        out = pd.DataFrame(index=part.index)
        for i, name in enumerate(DRIFTS):
            for h, (lat, lon) in got.positions.items():
                rows = slice(i * n, (i + 1) * n)
                out[f"{name}_{h}"] = distance_km(
                    lat[rows], lon[rows], part[f"lat{h}"].to_numpy(), part[f"lon{h}"].to_numpy()
                )
        errors.append(out)
        for key in edges:
            edges[key] += int(getattr(got, key).reshape(len(DRIFTS), n).any(axis=0).sum())
    return pd.concat(errors).sort_index(), edges


def errors_table(cases: pd.DataFrame, drifts: pd.DataFrame) -> pd.DataFrame:
    """One row per case with every method's error at every horizon."""
    out = cases[["case_id", "id", "drogued", "in_demo_box", "has_past"]].join(drifts)
    past = persist(*(cases[c].to_numpy() for c in ("lat0", "lon0", "lat_past", "lon_past")))
    for h in HOURS:
        truth = cases[f"lat{h}"].to_numpy(), cases[f"lon{h}"].to_numpy()
        out[f"circle_{h}"] = distance_km(cases["lat0"], cases["lon0"], *truth)
        out[f"persistence_{h}"] = distance_km(*past[h], *truth)
    return out


def step_check(current: Cube, wind: Cube, cases: pd.DataFrame, windage: float) -> dict:
    """How far positions move when the time step is made much shorter."""
    sample = cases.sample(STEP_CHECK_CASES, random_state=0)
    apart = []
    for part in months(sample, "t0"):
        end = part["t0"].max() + pd.Timedelta(hours=GATE_HOURS)
        near = windows(current, wind, part["t0"].min(), end)
        starts = [part[c].to_numpy() for c in ("lat0", "lon0", "t0")]
        coarse, fine = (
            advect(*near, *starts, windage, hours=(GATE_HOURS,), step_min=step).positions
            for step in (60, STEP_CHECK_MIN)
        )
        apart.append(distance_km(*coarse[GATE_HOURS], *fine[GATE_HOURS]))
    km = np.concatenate(apart)
    return {
        "cases": len(km),
        "median_km": float(np.median(km)),
        "max_km": float(km.max()),
    }


def score(errors: pd.DataFrame, methods: tuple[str, ...]) -> dict:
    """Median error and area, and paired differences of median area against both windages."""
    columns = [f"{m}_{h}" for m in methods for h in HOURS]
    values = errors[columns].to_numpy()
    point, resampled = area_quantiles(values, buoy_draws(errors["id"].to_numpy()))
    low, high = interval(resampled)

    def triple(q: int, i: int, scale=lambda x: x) -> list[float]:
        return [float(scale(v)) for v in (point[q, i], low[q, i], high[q, i])]

    def radius(area: float) -> float:
        return np.sqrt(area / np.pi)

    out = {"cases": len(errors), "buoys": int(errors["id"].nunique()), "methods": {}}
    for m in methods:
        out["methods"][m] = {
            str(h): {
                "error_km": triple(0, columns.index(f"{m}_{h}"), radius),
                "area_km2": triple(0, columns.index(f"{m}_{h}")),
                "area90_km2": triple(1, columns.index(f"{m}_{h}")),
            }
            for h in HOURS
        }
    out["differences"] = {}
    for reference in ("windage", "windage_drogue"):
        out["differences"][reference] = {}
        for m in methods:
            if m == reference:
                continue
            by_hour = {}
            for h in HOURS:
                i, j = columns.index(f"{m}_{h}"), columns.index(f"{reference}_{h}")
                low_d, high_d = interval(resampled[:, 0, i] - resampled[:, 0, j])
                by_hour[str(h)] = [float(point[0, i] - point[0, j]), float(low_d), float(high_d)]
            out["differences"][reference][m] = by_hour
    return out


def gate(group: dict) -> dict:
    """The bar Step 1.6 has to beat at 48 h, on all test cases."""
    hour = str(GATE_HOURS)

    def area(part: str, method: str) -> float:
        return group[part]["methods"][method][hour]["area_km2"][0]

    windages = ("windage", "windage_drogue")
    bar = min(windages, key=lambda m: area("all_cases", m))
    past_bar = min(windages, key=lambda m: area("has_past", m))
    differences = group["has_past"]["differences"][past_bar]["persistence"][hour]
    return {
        "hours": GATE_HOURS,
        "bar_method": bar,
        "bar_area_km2": area("all_cases", bar),
        "past_bar_method": past_bar,
        "past_bar_area_km2": area("has_past", past_bar),
        "persistence_area_km2": area("has_past", "persistence"),
        "persistence_minus_past_bar": differences,
        "persistence_beats_windage": area("has_past", "persistence") < area("has_past", past_bar),
    }


def main() -> None:
    """Fit on train, score on test, save the numbers and the table."""
    sys.stdout.reconfigure(encoding="utf-8")  # the Windows console cannot print the table
    cases = pd.read_parquet(DATA / "cases.parquet")
    tracks = pd.read_parquet(DATA / "buoys_clean.parquet")
    test = cases[cases["split"] == "test"].reset_index(drop=True)
    train_ids = set(cases.loc[cases["split"] == "train", "id"])
    if train_ids & set(cases.loc[cases["split"] != "train", "id"]):
        raise ValueError("a validation or test buoy would be used to fit the windage")
    current, wind = glorys_cube(), wind_cube()

    print("fitting windage on the train buoys ...", flush=True)
    fitted = fit(current, wind, tracks[tracks["id"].isin(train_ids)])
    windage = {name: v["value"] for name, v in fitted.items()}
    print(f"windage: {windage}", flush=True)

    print(f"drifting {len(test):,} test cases ...", flush=True)
    drifts, edges = run_drifts(current, wind, test, windage)
    errors = errors_table(test, drifts)
    errors.to_parquet(DATA / "baseline_errors.parquet", index=False)

    results = {"windage": fitted, "edges": edges}
    results["step_check"] = step_check(current, wind, test, windage["one"])
    print(f"step check: {results['step_check']}", flush=True)

    groups = {
        "all": errors,
        "undrogued": errors[~errors["drogued"]],
        "demo_box": errors[errors["in_demo_box"]],
    }
    results["groups"] = {}
    for name, rows in groups.items():
        print(f"bootstrap: {name} ({len(rows):,} cases) ...", flush=True)
        results["groups"][name] = {
            "all_cases": score(rows, ALL_CASE_METHODS),
            "has_past": score(rows[rows["has_past"]], (*ALL_CASE_METHODS, "persistence")),
        }
    results["gate"] = gate(results["groups"]["all"])

    (DATA / "baselines.json").write_text(json.dumps(results, indent=2))
    section = render(results)
    write_section(EVALUATION, section)
    print(f"\n{section}")


if __name__ == "__main__":
    main()
