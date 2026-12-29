"""Step 3.6: check replayed test buoys, then write the ones the /replay page plays back.

Run from the repo root, with ml's virtual environment:
    python ml/08_replays.py
    python ml/08_replays.py --saved-check --accept-failed   # reuse the check already run

The check runs first, on 200 demo-box test cases picked with a fixed seed. If it fails, no page
files are written unless ``--accept-failed`` is given. Nothing here is tuned on the test split.
Writes data/replay_check.json, the replay section of docs/EVALUATION.md and
web/public/replay/*.json.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from baseline_report import write_section
from case_drift import model_correction
from check_forcing import glorys_cube, wind_cube
from replay import drift_clouds, passes, pick_pages, score_cloud, truth_at
from scoring import ratio_interval
from sim.correction import load
from sim.probability import containment, prob_grid
from training_data import add_past, deep_cube

# the live map's cell outlines; only the engine itself (sim) is installed in ml's environment
sys.path.append(str(Path(__file__).resolve().parents[1] / "api"))
from service.geojson import rings  # noqa: E402

ML = Path(__file__).parent
DATA = ML / "data"
ROOT = ML.parent
MODELS = ROOT / "api" / "models"
PAGES = ROOT / "web" / "public" / "replay"
EVALUATION = ROOT / "docs" / "EVALUATION.md"
START, END = "<!-- replay:start -->", "<!-- replay:end -->"

# written under the table when the rule failed and the result was kept (decided 30 Dec 2026)
ACCEPTED = (
    "**The rule failed at 24 h by over-coverage:** 95% of true positions were inside the 90% "
    "area, so the area is wider than needed there. It errs on the side of caution: the failure "
    "is not buoys being missed. Step 1.6's 89% was also measured on demo-box cases, so the area "
    "of sea does not explain the gap. A likely cause, not tested, is how the area is made (most "
    "probable cells of 5,000 particles here, ellipses of 200 there), along with this being a "
    "sample of 200 cases. Accepted as it is on 30 Dec 2026; nothing was tuned on the test split "
    "and the check was not re-run."
)

CASES = 200
SEED = 0
PARTICLES = 5000  # the product's own cloud size
BATCH = 8  # cases drifted together
STEP_H, LAST_H = 3, 72
LEADS = (24, 48, 72)


class Replayer:
    """The frozen models and the historical forcing, ready to drift cases."""

    def __init__(self) -> None:
        settings = json.loads((MODELS / "settings.json").read_text())
        model = settings["models"]["with_track"]
        self.windage = settings["windage"]
        self.noise = model["noise"]["sigma"], model["noise"]["tau_h"]
        self.factory = model_correction(load(MODELS, "with_track"), tuple(model["features"]))
        self.cubes = glorys_cube(), wind_cube(), deep_cube()

    def clouds(self, cases: pd.DataFrame, hours: tuple[int, ...], seed: int) -> dict:
        return drift_clouds(
            self.cubes,
            cases,
            self.windage,
            self.factory,
            self.noise,
            PARTICLES,
            hours,
            seed,
        )


def check(replayer: Replayer, cases: pd.DataFrame) -> dict:
    """Score the fixed sample at each lead time."""
    rows = []
    for first in range(0, len(cases), BATCH):
        part = cases.iloc[first : first + BATCH]
        got = replayer.clouds(part, LEADS, SEED + first)
        for i, case in enumerate(part.itertuples()):
            for h in LEADS:
                truth = getattr(case, f"lat{h}"), getattr(case, f"lon{h}")
                lat, lon = got[h]
                rows.append({"hour": h, "buoy": case.id, **score_cloud(lat[i], lon[i], truth)})
        print(f"checked {min(first + BATCH, len(cases))} of {len(cases)}", flush=True)
    scores = pd.DataFrame(rows)
    expected = json.loads((DATA / "model_test.json").read_text())["coverage"]["with_track"]
    leads = {}
    for h in LEADS:
        at = scores[scores["hour"] == h]
        row: dict = {"expected90": expected["demo_box"][str(h)]["coverage90"][0]}
        for level in (50, 90):
            inside = at[f"inside{level}"].to_numpy(dtype=float)
            low, high = ratio_interval(at["buoy"].to_numpy(), inside, np.ones(len(inside)))
            row[f"inside{level}"] = [float(inside.mean()), low, high]
            row[f"area{level}_km2"] = float(at[f"area{level}"].median())
        row["error_km"] = float(at["error_km"].median())
        share, low, high = row["inside90"]
        row["passed"] = passes(share, (low, high), row["expected90"])
        leads[str(h)] = row
    return {
        "cases": len(cases),
        "buoys": int(cases["id"].nunique()),
        "particles": PARTICLES,
        "seed": SEED,
        "leads": leads,
        "passed": all(row["passed"] for row in leads.values()),
    }


def report(result: dict) -> str:
    """The section of docs/EVALUATION.md."""

    def share(values: list[float]) -> str:
        return f"{values[0]:.0%} ({values[1] * 100:.0f} to {values[2]:.0%})"

    lines = [
        START,
        "",
        "## Step 3.6: buoy replays",
        "",
        "Written by `python ml/08_replays.py`; do not edit by hand. Real NOAA drifting buoys from "
        "the test split, not missing boats, drifted with historical forcing as in Step 1.6 (the "
        "buoy's own wind push, not a boat's). The areas are the product's most probable cells "
        f"from {result['particles']:,} particles, so they differ from Step 1.6's ellipses of 200.",
        "",
        f"{result['cases']} cases starting inside the demo box with a 24 h past track, from "
        f"{result['buoys']} buoys, picked with seed {result['seed']}. Brackets are 95% intervals "
        "from resampling whole buoys. Rule fixed before the run: at each lead most buoys are "
        "inside the 90% area and the interval holds Step 1.6's share.",
        "",
        "| Lead | Inside 50% area | Inside 90% area | Step 1.6 (90%) | Median 90% area, km² "
        "| Median error, km | Result |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for hour, row in result["leads"].items():
        lines.append(
            f"| {hour} h | {share(row['inside50'])} | {share(row['inside90'])} | "
            f"{row['expected90']:.0%} | {row['area90_km2']:,.0f} | {row['error_km']:.1f} | "
            f"{'pass' if row['passed'] else '**fail**'} |"
        )
    if not result["passed"] and result.get("accepted"):
        lines += ["", ACCEPTED]
    return "\n".join([*lines, "", END])


def page(replayer: Replayer, case: pd.DataFrame, track: pd.DataFrame) -> dict:
    """One buoy's replay: the forecast areas and the true positions every few hours."""
    one = case.iloc[0]
    hours = tuple(range(STEP_H, LAST_H + 1, STEP_H))
    got = replayer.clouds(case, hours, SEED)
    frames = []
    for h in hours:
        lat, lon = got[h][0][0], got[h][1][0]
        truth = truth_at(track, one["t0"], h)
        scored = score_cloud(lat, lon, truth)
        grid = prob_grid(lat, lon)
        frames.append(
            {
                "hour": h,
                **{
                    f"ring{level}": [_round(loop) for loop in rings(grid, containment(grid, level))]
                    for level in (50, 90)
                },
                "centre": [round(float(lon.mean()), 4), round(float(lat.mean()), 4)],
                "area90": round(float(scored["area90"])),
                "truth": [round(truth[1], 4), round(truth[0], 4)],
                "errorKm": round(float(scored["error_km"]), 1),
                "inside50": scored["inside50"],
                "inside90": scored["inside90"],
            }
        )
    past = track[track["time"].between(one["t0"] - pd.Timedelta(hours=24), one["t0"])]
    return {
        "buoy": str(one["id"]),
        "startUtc": f"{one['t0']:%Y-%m-%dT%H:%M:%SZ}",
        "start": [round(float(one["lon0"]), 4), round(float(one["lat0"]), 4)],
        "past": _round([[r.lon, r.lat] for r in past.iloc[::3].itertuples()]),
        "frames": frames,
    }


def _round(points: list) -> list[list[float]]:
    return [[round(float(x), 4), round(float(y), 4)] for x, y in points]


def write_pages(replayer: Replayer, cases: pd.DataFrame, result: dict) -> None:
    """One file per chosen buoy, and an index with the check's result."""
    errors = pd.read_parquet(DATA / "model_errors.parquet")
    buoys = pd.read_parquet(
        DATA / "buoys_clean.parquet", columns=["segment_id", "time", "lat", "lon"]
    )
    PAGES.mkdir(parents=True, exist_ok=True)
    index = []
    for percentile, case_id in pick_pages(errors, cases):
        case = cases[cases["case_id"] == case_id]
        track = buoys[buoys["segment_id"] == case.iloc[0]["segment_id"]].sort_values("time")
        data = page(replayer, case, track)
        (PAGES / f"{data['buoy']}.json").write_text(
            json.dumps(data, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n"
        )
        index.append({"buoy": data["buoy"], "startUtc": data["startUtc"], "percentile": percentile})
        last = data["frames"][-1]
        print(f"p{percentile} {case_id}: {last['errorKm']} km at {LAST_H} h", flush=True)
    summary = {
        "cases": result["cases"],
        "inside90": {h: row["inside90"][0] for h, row in result["leads"].items()},
    }
    (PAGES / "index.json").write_text(
        json.dumps({"check": summary, "buoys": index}, indent=1) + "\n",
        encoding="utf-8",
        newline="\n",
    )


def run_check(replayer: Replayer, cases: pd.DataFrame) -> dict:
    """Pick the fixed sample, score it and save the result."""
    errors = pd.read_parquet(DATA / "model_errors.parquet")
    in_box = set(errors.loc[errors["in_demo_box"] & errors["has_past"], "case_id"])
    usable = cases[cases["case_id"].isin(in_box)]
    sample = usable.sample(CASES, random_state=SEED).sort_values("t0").reset_index(drop=True)
    return check(replayer, sample)


def main() -> None:
    """Check, report, and if the rule holds or its failure is accepted write the page files."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--saved-check", action="store_true", help="reuse data/replay_check.json")
    parser.add_argument("--accept-failed", action="store_true", help="write pages anyway")
    args = parser.parse_args()
    replayer = Replayer()
    cases = pd.read_parquet(DATA / "cases.parquet")
    cases = cases[cases["split"] == "test"].reset_index(drop=True)
    cases = add_past(cases, *replayer.cubes[:2], replayer.windage)
    saved = DATA / "replay_check.json"
    result = json.loads(saved.read_text()) if args.saved_check else run_check(replayer, cases)
    result["accepted"] = args.accept_failed and not result["passed"]
    saved.write_text(json.dumps(result, indent=2))
    write_section(EVALUATION, report(result), START, END)
    for hour, row in result["leads"].items():
        print(f"{hour} h: inside 90% {row['inside90']}, passed {row['passed']}")
    if not (result["passed"] or result["accepted"]):
        raise SystemExit("the replay check FAILED: no page files written")
    write_pages(replayer, cases, result)


if __name__ == "__main__":
    main()
