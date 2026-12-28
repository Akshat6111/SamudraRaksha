"""Every result number typed into a page must match the file it comes from."""

import json
import re
from pathlib import Path

from build_data import ROOT
from evaluation_replay import EVALUATION
from sim.engine import DEFAULT_PARTICLES

SITE = Path(__file__).resolve().parents[1]


def page(name: str) -> str:
    return (SITE / name).read_text(encoding="utf-8").replace("&nbsp;", " ")


def data(name: str) -> dict | list:
    text = (SITE / "data" / name).read_text(encoding="utf-8")
    return json.loads(text[text.index("=") + 1 : text.rindex(";")])


def test_case_and_buoy_counts_on_the_landing_page_are_in_the_evaluation_file() -> None:
    found = re.search(r"same ([\d,]+) cases, from (\d+) NOAA", page("index.html"))
    assert found
    cases, buoys = found.groups()
    line = f"cases with a 24 h past track: {cases} cases, {buoys} buoys"
    assert line in EVALUATION.read_text(encoding="utf-8")


def test_the_big_number_is_the_ai_bar() -> None:
    shown = re.search(r"<span data-count>([\d,]+)</span>", page("index.html"))
    assert shown
    assert int(shown.group(1).replace(",", "")) == data("landing-data.js")["areas48"]["ai"]


def test_replay_page_names_the_test_years_of_its_buoys() -> None:
    years = {case["startUtc"][:4] for case in data("replay-data.js")}
    assert years <= {"2019", "2020", "2021"}
    assert "2019–2021 test set" in page("replay.html")


def test_particle_count_on_screen_is_the_engine_default() -> None:
    for name in ("room.js", "states.js"):
        shown = re.search(r"([\d,]+) simulated drifts", page(name))
        assert shown
        assert int(shown.group(1).replace(",", "")) == DEFAULT_PARTICLES


def test_the_quoted_server_time_is_the_measured_medians() -> None:
    roadmap = (ROOT / "docs" / "ROADMAP.md").read_text(encoding="utf-8")
    medians = re.search(
        r"72 h physics job took [^(]*\(median ([\d.]+)\) and an AI job [^(]*\(median ([\d.]+)\)",
        roadmap,
    )
    assert medians
    physics, ai = map(float, medians.groups())
    assert f"{physics:.0f}–{ai:.0f} seconds" in page("states.js")


def test_the_grace_period_is_the_database_default() -> None:
    sql = ROOT / "supabase" / "migrations" / "20261224000900_overdue_alerts.sql"
    grace = re.search(r"grace_min integer not null default (\d+)", sql.read_text(encoding="utf-8"))
    assert grace
    assert f"{grace.group(1)} minutes’ grace" in page("room.js")
