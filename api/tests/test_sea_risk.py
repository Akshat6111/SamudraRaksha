"""Tests for the sea forecast job, without any network."""

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from jobs import sea_level, sea_risk

NOW = datetime(2026, 1, 10, 5, 30, tzinfo=UTC)
START = datetime(2026, 1, 10, tzinfo=UTC)
POINTS = [
    sea_risk.Point("A", 17.0, 83.0),
    sea_risk.Point("A", 16.9, 83.2),
    sea_risk.Point("B", 20.0, 87.0),
]
CASES = json.loads(
    (Path(__file__).resolve().parents[2] / "web" / "lib" / "sea" / "cases.json").read_text()
)


def hourly(**series: list) -> dict:
    times = [f"{START + timedelta(hours=i):%Y-%m-%dT%H:%M}" for i in range(sea_risk.HOURS)]
    return {"time": times} | series


def replies(change=lambda kind, i, place: None) -> httpx.Client:
    """Calm answers, with ``change`` free to spoil one place."""

    def answer(request: httpx.Request) -> httpx.Response:
        wave = "marine" in request.url.host
        places = []
        for i, point in enumerate(POINTS):
            if wave:
                series = {
                    f"wave_height_{m}": [0.5 + i / 10] * sea_risk.HOURS
                    for m in sea_risk.WAVE_MODELS
                }
            else:
                series = {
                    f"{name}_{m}": [value] * sea_risk.HOURS
                    for name, value in (("wind_speed_10m", 10.0), ("wind_gusts_10m", 20.0))
                    for m in sea_risk.WIND_MODELS
                }
            place = {"latitude": point.lat, "longitude": point.lon, "hourly": hourly(**series)}
            change("wave" if wave else "wind", i, place)
            places.append(place)
        return httpx.Response(200, json=places)

    return httpx.Client(transport=httpx.MockTransport(answer))


def test_a_harbour_keeps_the_worst_of_its_points_and_models() -> None:
    def rough(kind: str, i: int, place: dict) -> None:
        if (kind, i) == ("wave", 1):
            place["hourly"]["wave_height_meteofrance_wave"][7] = 3.0
        if (kind, i) == ("wind", 0):
            place["hourly"]["wind_gusts_10m_gfs_global"][8] = 50.0

    a, b = sea_risk.fetch(POINTS, NOW, replies(rough))
    assert (a.harbour, b.harbour) == ("A", "B")
    assert a.starts_at == START
    assert a.wave_m[7] == 3.0 and a.wave_m[8] == 0.6
    assert a.gust_kmh[8] == 50.0 and b.gust_kmh[8] == 20.0
    assert len(b.wind_kmh) == sea_risk.HOURS


@pytest.mark.parametrize("bad", [None, -1.0, 31.0])
def test_a_missing_or_unbelievable_value_stops_the_job(bad: float | None) -> None:
    def spoil(kind: str, i: int, place: dict) -> None:
        if (kind, i) == ("wave", 2):
            place["hourly"]["wave_height_ecmwf_wam"][40] = bad

    with pytest.raises(ValueError, match="missing or unbelievable"):
        sea_risk.fetch(POINTS, NOW, replies(spoil))


def test_a_short_answer_or_a_far_cell_stops_the_job() -> None:
    def short(kind: str, i: int, place: dict) -> None:
        place["hourly"]["time"] = place["hourly"]["time"][:48]

    def far(kind: str, i: int, place: dict) -> None:
        place["latitude"] += 1.0

    with pytest.raises(ValueError, match="hours"):
        sea_risk.fetch(POINTS, NOW, replies(short))
    with pytest.raises(ValueError, match="degrees away"):
        sea_risk.fetch(POINTS, NOW, replies(far))


def test_the_table_reads_the_next_24_hours_only() -> None:
    def later(kind: str, i: int, place: dict) -> None:
        if kind == "wave":
            for model in sea_risk.WAVE_MODELS:
                place["hourly"][f"wave_height_{model}"][31] = 9.0
                place["hourly"][f"wave_height_{model}"][30] = 1.3

    lines = sea_risk.table(sea_risk.fetch(POINTS, NOW, replies(later)), NOW).splitlines()
    assert lines[2] == "| A | 1.3 | 10 | 20 | CAREFUL |"


def test_the_upload_is_one_request_with_every_harbour() -> None:
    sent: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        if request.method == "GET":
            return httpx.Response(200, json=[{"id": "1", "name": "A"}, {"id": "2", "name": "B"}])
        return httpx.Response(201)

    forecasts = sea_risk.fetch(POINTS, NOW, replies())
    client = httpx.Client(transport=httpx.MockTransport(answer))
    sea_risk.upload(forecasts, NOW, "https://x.supabase.co/", "key", client)
    post = sent[1]
    assert [r.method for r in sent] == ["GET", "POST"]
    assert post.url.path == "/rest/v1/sea_forecasts"
    assert post.headers["apikey"] == "key"
    assert "merge-duplicates" in post.headers["prefer"]
    rows = json.loads(post.content)
    assert [r["harbour_id"] for r in rows] == ["1", "2"]
    assert all(len(r[k]) == 72 for r in rows for k in ("wave_m", "wind_kmh", "gust_kmh"))


def test_an_unknown_harbour_saves_nothing() -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        assert request.method == "GET"
        return httpx.Response(200, json=[{"id": "1", "name": "A"}])

    forecasts = sea_risk.fetch(POINTS, NOW, replies())
    client = httpx.Client(transport=httpx.MockTransport(answer))
    with pytest.raises(ValueError, match="B"):
        sea_risk.upload(forecasts, NOW, "https://x.supabase.co", "key", client)


@pytest.mark.parametrize("case", CASES)
def test_levels_agree_with_the_website(case: dict) -> None:
    got = sea_level.level_of(case["waveM"], case["windKmh"], case["gustKmh"])
    assert got == case["level"]


def test_every_harbour_has_three_points() -> None:
    points = sea_risk.read_points()
    harbours = {p.harbour for p in points}
    assert len(harbours) == 16
    assert all(sum(p.harbour == h for p in points) == 3 for h in harbours)
