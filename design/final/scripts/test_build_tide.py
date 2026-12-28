"""Tests for the landing data: the helper rules and the generated file."""

import json

import numpy as np
import pytest
from build_tide import MAX_OFFSHORE_KM, OUT, nearest_particle, shore_km
from evaluation_replay import EVALUATION, bar_areas


@pytest.fixture(scope="module")
def data() -> dict:
    """The generated data file; run build_tide.py first."""
    if not OUT.exists():
        pytest.skip("landing-data.js has not been built")
    text = OUT.read_text(encoding="utf-8")
    return json.loads(text[text.index("=") + 1 : text.rindex(";")])


def test_nearest_particle_picks_the_one_closest_to_the_target() -> None:
    lat = np.array([16.0, 16.8, 17.5])
    lon = np.array([82.0, 82.5, 83.0])
    assert nearest_particle(lat, lon, (16.84, 82.51)) == 1


def test_shore_km_is_the_distance_to_the_closest_vertex() -> None:
    rings = [[[82.0, 17.0], [82.0, 18.0], [81.0, 18.0]]]
    assert shore_km(17.0, 82.1, rings) == pytest.approx(10.6, abs=0.2)


def test_the_demo_run_uses_the_ai_and_starts_where_a_phone_has_signal(data: dict) -> None:
    case = data["case"]
    assert case["mode"] == "ai"
    assert case["offshoreKm"] <= MAX_OFFSHORE_KM
    assert case["landShare"] < 0.05


def test_there_is_one_frame_an_hour_and_the_50_area_is_inside_the_90(data: dict) -> None:
    frames = data["case"]["frames"]
    assert [f["hour"] for f in frames] == list(range(73))
    assert all(0 < f["area50"] <= f["area90"] for f in frames)


def test_the_bars_and_headline_come_from_the_evaluation_file(data: dict) -> None:
    bars = bar_areas(EVALUATION.read_text(encoding="utf-8"))
    assert data["areas48"] == bars
    assert data["smallerThanPhysics"] == round(100 * (1 - bars["ai"] / bars["physics"]))


def test_reporting_nothing_in_zone_a_moves_the_plan(data: dict) -> None:
    case = data["case"]
    assert case["after"]["plan"]["teams"] != case["before"]["plan"]["teams"]
    assert len(case["before"]["plan"]["teams"]) == 3
