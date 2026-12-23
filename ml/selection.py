"""Try a model on the validation years and apply the rule for keeping a change."""

import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
from case_drift import drift_errors, model_correction
from geography import Shore
from model import matrix, train
from scoring import area_km2
from sim.drift import HOURS
from training_data import smoothed, target

SELECT_HOURS = 48
MIN_GAIN = 0.02  # a change must shrink the area by this much to stay


def groups(cases: pd.DataFrame) -> dict[str, pd.Series]:
    """The case groups every validation number is shown for, undrogued first."""
    return {
        "undrogued": ~cases["drogued"],
        "all": pd.Series(True, index=cases.index),
        "demo_box": cases["in_demo_box"],
    }


def areas(errors: pd.DataFrame, name: str, cases: pd.DataFrame) -> dict:
    """Median area (km²) per group and horizon."""
    return {
        group: {
            str(h): float(np.median(area_km2(errors.loc[mask[mask].index, f"{name}_{h}"])))
            for h in HOURS
        }
        for group, mask in groups(cases).items()
    }


class Trials:
    """Train, drift the validation cases and remember every attempt of one model."""

    def __init__(self, kind: str, rows: pd.DataFrame, cases: pd.DataFrame, cubes: tuple,
                 windage: dict, log: list, results: Path, stokes=None,
                 shore: Shore | None = None) -> None:  # fmt: skip
        self.kind, self.cases, self.cubes = kind, cases, cubes
        self.windage, self.log, self.results = windage, log, results
        self.stokes, self.shore = stokes, shore
        self.parts = {s: rows[rows["split"] == s] for s in ("train", "validation")}
        self.y = {s: target(part, windage) for s, part in self.parts.items()}

    def run(self, names: tuple[str, ...], params: dict, why: str, smooth_h: int = 0) -> dict:
        """One attempt: its velocity error and drifted areas.

        ``smooth_h`` smooths the training target only; the error is measured on the raw one.
        """
        begun = time.monotonic()
        fit, check = ((matrix(names, self.parts[s]), self.y[s]) for s in ("train", "validation"))
        if smooth_h:
            fit = fit[0], smoothed(self.parts["train"], fit[1], smooth_h)
        boosters, rmse = train(names, fit, check, params)
        errors = drift_errors(
            *self.cubes,
            self.cases,
            self.windage,
            model_correction(boosters, names, self.stokes, self.shore),
            "ai",
        )
        trial = {
            "model": self.kind,
            "why": why,
            "features": list(names),
            "params": params,
            "smooth_h": smooth_h,
            "trees": [b.num_trees() for b in boosters],
            "rmse_ms": rmse,
            "area_km2": areas(errors, "ai", self.cases),
            "seconds": round(time.monotonic() - begun),
        }
        self.log.append(trial)
        self.results.write_text(json.dumps({"trials": self.log}, indent=2))
        undrogued, every = (trial["area_km2"][g][str(SELECT_HOURS)] for g in ("undrogued", "all"))
        print(
            f"{self.kind} {why} {params}: rmse {rmse:.4f}, 48 h undrogued {undrogued:,.0f}, "
            f"all {every:,.0f} km², trees {trial['trees']}, {trial['seconds']} s",
            flush=True,
        )
        return trial | {"boosters": boosters}


def area48(trial: dict) -> float:
    """The number models are chosen by."""
    return trial["area_km2"]["all"][str(SELECT_HOURS)]


def earns_its_place(with_it: dict, without: dict) -> bool:
    """Whether features cut the area by ``MIN_GAIN`` and lower the velocity error."""
    return area48(with_it) <= (1 - MIN_GAIN) * area48(without) and (
        with_it["rmse_ms"] < without["rmse_ms"]
    )
