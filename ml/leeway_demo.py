"""Step 1.7: one case drifted as a buoy and as a fishing boat, drawn side by side.

Run from the repo root after ml/06_physics_noise.py:  python ml/leeway_demo.py
The case is a validation one in the demo box with a typical 72 h displacement. The boat is
hypothetical: no boat was there. Writes docs/img/leeway_demo.png and data/leeway_demo.json.
"""

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from boat_report import write_boat_section
from buoys import distance_km
from check_forcing import glorys_cube, wind_cube
from matplotlib.lines import Line2D
from sim.boat_drift import boat_cloud
from sim.drift import HOURS, advect
from sim.leeway import FISHING, boat_type
from sim.noise import noise, with_noise
from sim.probability import KM_PER_DEG, area_km2, containment, prob_grid

ML = Path(__file__).parent
DATA = ML / "data"
FIGURE = ML.parent / "docs" / "img" / "leeway_demo.png"
PARTICLES = 5000
SHOWN_HOUR = 48
SEED = 0
BUOY, BOAT = "#2a78d6", "#eb6834"
INK, MUTED, SURFACE = "#0b0b0b", "#52514e", "#fcfcfb"


def pick_case(cases: pd.DataFrame) -> pd.Series:
    """The undrogued demo-box validation case whose 72 h displacement is the median."""
    mine = cases[(cases["split"] == "validation") & ~cases["drogued"] & cases["in_demo_box"]]
    moved = distance_km(mine["lat0"], mine["lon0"], mine["lat72"], mine["lon72"])
    order = np.argsort(np.asarray(moved), kind="stable")
    return mine.iloc[order[len(order) // 2]]


def clouds(case: pd.Series, settings: dict) -> dict:
    """Particle positions of the buoy, the boat and a boat that never jibes."""
    current, wind = glorys_cube(), wind_cube()
    start = (
        np.full(PARTICLES, case["lat0"]),
        np.full(PARTICLES, case["lon0"]),
        np.repeat(np.datetime64(case["t0"], "ns"), PARTICLES),
    )
    physics = settings["physics"]["noise"]
    errors = noise(PARTICLES, max(HOURS), rng=np.random.default_rng(SEED), **physics)
    buoy = advect(
        current,
        wind,
        *start,
        settings["windage"]["undrogued"],
        correction=with_noise(None, start[2], errors),
    )
    boat = {
        name: boat_cloud(
            current,
            wind,
            *start,
            boat_type(FISHING),
            rng=np.random.default_rng(SEED),
            jibe_per_hour=rate,
            **physics,
        )
        for name, rate in (("boat", 0.04), ("boat_no_jibe", 0.0))
    }
    return {"buoy": buoy.positions} | {name: got.positions for name, got in boat.items()}


def areas(positions: dict) -> dict:
    """50% and 90% map areas at every horizon."""
    out = {}
    for h, (lat, lon) in positions.items():
        grid = prob_grid(lat, lon)
        out[str(h)] = {str(p): area_km2(grid, containment(grid, p)) for p in (50, 90)}
    return out


def draw_figure(case: pd.Series, got: dict) -> None:
    """Two panels on one scale: where the buoy could be, and where a fishing boat could be."""
    plt.rcParams.update({"font.family": "sans-serif", "text.color": INK, "font.size": 10})
    figure, axes = plt.subplots(
        1, 2, figsize=(10, 5.2), sharex=True, sharey=True, layout="constrained"
    )
    figure.set_facecolor(SURFACE)
    east_km = KM_PER_DEG * np.cos(np.radians(case["lat0"]))

    def to_km(lat, lon):  # noqa: ANN001, ANN202
        return (lon - case["lon0"]) * east_km, (lat - case["lat0"]) * KM_PER_DEG

    panels = (("buoy", "Undrogued buoy", BUOY), ("boat", "Fishing boat (hypothetical)", BOAT))
    for axis, (name, title, colour) in zip(axes, panels, strict=True):
        grid = prob_grid(*got[name][SHOWN_HOUR])
        x, _ = to_km(case["lat0"], grid.lons)
        _, y = to_km(grid.lats, case["lon0"])
        inner, outer = (containment(grid, p) for p in (50, 90))
        level_90, level_50 = (grid.probability[m].min() for m in (outer, inner))
        top = grid.probability.max() * 1.01
        for low, alpha in ((level_90, 0.25), (level_50, 0.6)):
            axis.contourf(x, y, grid.probability, [low, top], colors=[colour], alpha=alpha)
        axis.contour(x, y, grid.probability, [level_90, level_50], colors=[colour], linewidths=1.5)
        axis.plot(0, 0, "o", color=INK, markersize=8)
        if name == "buoy":
            truth = to_km(case[f"lat{SHOWN_HOUR}"], case[f"lon{SHOWN_HOUR}"])
            axis.plot(*truth, "X", color=INK, markersize=11, markeredgecolor=SURFACE)
        both = f"90% area {area_km2(grid, outer):,.0f} km², 50% {area_km2(grid, inner):,.0f} km²"
        axis.set_title(f"{title}\n{both}", fontsize=10, color=INK)
        axis.set_aspect("equal")
        axis.set_xlabel("km east of start", color=MUTED)
        axis.grid(color="#e4e3df", linewidth=0.6)
        axis.set_axisbelow(True)
        axis.set_facecolor(SURFACE)
        axis.tick_params(colors=MUTED)
        for spine in axis.spines.values():
            spine.set_visible(False)
    axes[0].set_ylabel("km north of start", color=MUTED)
    marks = [
        Line2D([], [], marker="o", color=INK, linestyle="", label="start"),
        Line2D([], [], marker="X", color=INK, linestyle="", label="where the buoy really was"),
    ]
    figure.legend(handles=marks, loc="outside lower center", ncols=2, frameon=False)
    figure.suptitle(
        f"{SHOWN_HOUR} h after {case['t0']:%d %b %Y %H:%M} UTC from "
        f"{case['lat0']:.2f} N, {case['lon0']:.2f} E. Dark: 50%, light: 90%.",
        fontsize=11,
    )
    FIGURE.parent.mkdir(parents=True, exist_ok=True)
    figure.savefig(FIGURE, dpi=130, facecolor=SURFACE)
    plt.close(figure)


def main() -> None:
    """Drift the case, draw it and save its areas."""
    cases = pd.read_parquet(DATA / "cases.parquet")
    settings = json.loads((ML.parent / "api" / "models" / "settings.json").read_text())
    case = pick_case(cases)
    got = clouds(case, settings)
    draw_figure(case, got)
    results = {
        "case_id": str(case["case_id"]),
        "particles": PARTICLES,
        "areas_km2": {name: areas(positions) for name, positions in got.items()},
    }
    (DATA / "leeway_demo.json").write_text(json.dumps(results, indent=2))
    write_boat_section()
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
