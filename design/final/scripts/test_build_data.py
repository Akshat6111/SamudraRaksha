"""Checks on the geometry helpers and on the data file the mockups draw."""

import json
from pathlib import Path

import numpy as np
import pytest
from build_data import (
    DATA_DIR,
    EAST,
    FRAME_STEP_H,
    HOURS,
    NORTH,
    SOUTH,
    WEST,
    clip_ring,
    loop_area_km2,
    outlines,
)
from sim.probability import prob_grid


def load(name: str) -> dict:
    text = (Path(DATA_DIR) / name).read_text(encoding="utf-8")
    return json.loads(text[text.index("=") + 1 :].rstrip().rstrip(";"))


@pytest.fixture(scope="module")
def drift() -> dict:
    return load("drift-data.js")


def test_clip_ring_cuts_to_the_box() -> None:
    square = [[0.0, 0.0], [4.0, 0.0], [4.0, 4.0], [0.0, 4.0]]
    clipped = np.array(clip_ring(square, (1.0, 1.0, 3.0, 3.0)))
    assert clipped.min() == 1.0 and clipped.max() == 3.0


def test_loop_area_of_one_degree_square_at_the_equator() -> None:
    square = np.array([[0.0, -0.5], [1.0, -0.5], [1.0, 0.5], [0.0, 0.5]])
    assert loop_area_km2(square) == pytest.approx(111.2**2, rel=0.01)


def test_outlines_surround_the_cloud() -> None:
    rng = np.random.default_rng(0)
    grid = prob_grid(rng.normal(16.0, 0.1, 5000), rng.normal(82.0, 0.1, 5000))
    loops = outlines(grid, 90)
    points = np.vstack(loops)
    assert points[:, 0].min() < 82.0 < points[:, 0].max()
    assert points[:, 1].min() < 16.0 < points[:, 1].max()


def test_frames_cover_every_step(drift: dict) -> None:
    assert [f["hour"] for f in drift["frames"]] == list(range(0, HOURS + 1, FRAME_STEP_H))


def test_half_area_is_inside_and_smaller_than_ninety(drift: dict) -> None:
    for frame in drift["frames"]:
        assert 0 < frame["area50"] < frame["area90"]
        inner = np.vstack(frame["levels"]["50"])
        outer = np.vstack(frame["levels"]["90"])
        assert (inner.min(axis=0) >= outer.min(axis=0)).all()
        assert (inner.max(axis=0) <= outer.max(axis=0)).all()


def test_the_cloud_grows(drift: dict) -> None:
    areas = [f["area90"] for f in drift["frames"]]
    assert areas[-1] > 10 * areas[0]


def test_plan_is_consistent_and_on_the_map(drift: dict) -> None:
    west, south, east, north = WEST, SOUTH, EAST, NORTH
    teams = drift["plan"]["teams"]
    assert drift["plan"]["success"] == pytest.approx(sum(t["success"] for t in teams), abs=1e-3)
    for team in teams:
        assert south < team["south"] < team["north"] < north
        assert west < team["west"] < team["east"] < east
        assert 0 < team["success"] <= team["pod"] < 1
