"""Tests for the daily forcing job, without any network."""

import importlib.util
import sys
from datetime import date, timedelta
from pathlib import Path

import httpx
import numpy as np
import pytest
import xarray as xr
from jobs import currents, update_forcing, wind
from sim.forcing import ArrayCube, ForecastForcing

TODAY = date(2026, 1, 20)


def cube(step_h: int, value: float = 0.2, spare_days: int = 0) -> ArrayCube:
    """A uniform grid over the job's period, plus ``spare_days`` at both ends."""
    first, last = update_forcing.period(TODAY)
    start = np.datetime64(first, "h") - np.timedelta64(24 * spare_days, "h")
    if step_h == 24:
        start += np.timedelta64(12, "h")
    end = np.datetime64(last, "h") + np.timedelta64(24 * spare_days + 23, "h")
    times = np.arange(start, end + np.timedelta64(1, "h"), np.timedelta64(step_h, "h"))
    data = {name: np.full((len(times), 3, 3), value) for name in ("u", "v")}
    return ArrayCube(times, [10, 11, 12], [85, 86, 87], data, step_h)


def good() -> ForecastForcing:
    return ForecastForcing(cube(24, spare_days=1), cube(1))


def test_wind_from_the_north_and_east_blows_south_and_west() -> None:
    u, v = wind.to_uv(np.array([5.0, 5.0]), np.array([0.0, 90.0]))
    np.testing.assert_allclose(u, [0, -5], atol=1e-9)
    np.testing.assert_allclose(v, [-5, 0], atol=1e-9)


def test_a_daily_current_is_placed_at_midday_and_rounded() -> None:
    values = np.full((2, 1, 3, 3), 0.12345, dtype=np.float32)
    values[:, :, 0, 0] = np.nan  # land
    dims = ("time", "depth", "latitude", "longitude")
    ds = xr.Dataset(
        {"uo": (dims, values), "vo": (dims, -values)},
        coords={
            "time": np.array(["2026-01-01", "2026-01-02"], dtype="datetime64[ns]"),
            "latitude": [10.0, 11.0, 12.0],
            "longitude": [85.0, 86.0, 87.0],
        },
    )
    got = currents.to_cube(ds.isel(depth=0))
    assert got.times[0] == np.datetime64("2026-01-01T12", "ns").astype("int64")
    np.testing.assert_allclose(got.data["u"][1, 1, 1], 0.123, rtol=1e-6)
    assert np.isnan(got.data["v"][0, 0, 0])


def reply(query: httpx.QueryParams) -> list[dict]:
    count = len(query["latitude"].split(","))
    hourly = {
        "time": ["2026-01-01T00:00", "2026-01-01T01:00"],
        "wind_speed_10m": [3.0, None],
        "wind_direction_10m": [180, None],
    }
    return [{"hourly": hourly} for _ in range(count)]


def test_wind_is_asked_in_paced_batches_and_missing_values_stay_missing() -> None:
    asked, waits = [], []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.params)
        if len(asked) == 1:
            return httpx.Response(429, text="slow down")
        return httpx.Response(200, json=reply(request.url.params))

    client = httpx.Client(transport=httpx.MockTransport(answer))
    got = wind.fetch(date(2026, 1, 1), date(2026, 1, 1), client, waits.append)
    points = len(wind.LATS) * len(wind.LONS)
    assert points == 2016
    batches = -(-points // wind.BATCH)
    assert len(asked) == batches + 1
    assert waits == [wind.RETRY_WAIT_S] + [wind.PAUSE_S] * (batches - 1)
    assert asked[0]["models"] == "ecmwf_ifs025" and asked[0]["wind_speed_unit"] == "ms"
    np.testing.assert_allclose(got.data["v"][0], 3.0, rtol=1e-6)
    assert np.isnan(got.data["u"][1]).all()


@pytest.mark.parametrize(
    ("error", "wait"),
    [
        (httpx.ConnectTimeout, wind.RECONNECT_WAIT_S),
        (httpx.ConnectError, wind.RECONNECT_WAIT_S),
        (httpx.ReadTimeout, wind.RETRY_WAIT_S),
    ],
)
def test_a_failed_connection_is_retried_sooner_than_other_failures(
    error: type[httpx.TransportError], wait: float
) -> None:
    asked, waits = [], []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request)
        if len(asked) == 1:
            raise error("no answer", request=request)
        return httpx.Response(200, json=reply(request.url.params))

    client = httpx.Client(transport=httpx.MockTransport(answer))
    wind.fetch(date(2026, 1, 1), date(2026, 1, 1), client, waits.append)
    assert waits[0] == wait


def test_wind_that_never_answers_stops_the_job() -> None:
    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(503)))
    with pytest.raises(RuntimeError, match="after 4 tries"):
        wind.fetch(TODAY, TODAY, client, lambda s: None)


def test_a_complete_file_passes_and_reads_back(tmp_path: Path) -> None:
    forcing = good()
    forcing.made_at = np.datetime64("2026-01-20T03:00:00")
    update_forcing.check(forcing, TODAY)
    update_forcing.write(forcing, tmp_path / "f.npz")
    got = ForecastForcing.load(tmp_path / "f.npz")
    assert got.made_at == forcing.made_at
    update_forcing.check(got, TODAY)


def test_the_file_covers_ten_past_days_and_a_240_h_drift() -> None:
    first, last = update_forcing.period(TODAY)
    assert TODAY - first >= timedelta(days=10)
    assert last - first >= timedelta(hours=240)


def holes(part: str) -> ForecastForcing:
    forcing = good()
    getattr(forcing, part).data["u"][5, 1, 1] = np.nan
    return forcing


def gap() -> ForecastForcing:
    forcing = good()
    air = forcing.wind
    keep = np.ones(len(air.times), dtype=bool)
    keep[50] = False
    air.times = air.times[keep]
    air.data = {name: a[keep] for name, a in air.data.items()}
    return forcing


def fast() -> ForecastForcing:
    return ForecastForcing(cube(24, spare_days=1), cube(1, value=90.0))


def short() -> ForecastForcing:
    return ForecastForcing(cube(24), cube(1))  # midday values do not reach the first hour


@pytest.mark.parametrize(
    ("forcing", "why"),
    [
        (holes("current"), "missing values at sea"),
        (holes("wind"), "wind data is missing"),
        (gap(), "gap in time"),
        (fast(), "not believable"),
        (short(), "covers"),
    ],
)
def test_a_bad_file_is_refused(forcing: ForecastForcing, why: str) -> None:
    with pytest.raises(ValueError, match=why):
        update_forcing.check(forcing, TODAY)


def test_the_box_and_grids_match_the_training_data() -> None:
    path = Path(__file__).resolve().parents[2] / "ml" / "forcing_tiles.py"
    spec = importlib.util.spec_from_file_location("training_tiles", path)
    tiles = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = tiles
    spec.loader.exec_module(tiles)
    assert (currents.LAT_RANGE, currents.LON_RANGE) == (tiles.LAT_RANGE, tiles.LON_RANGE)
    assert tiles.GLORYS.depth_m == currents.SURFACE_M
    for axis, (low, high) in ((wind.LATS, tiles.LAT_RANGE), (wind.LONS, tiles.LON_RANGE)):
        assert np.allclose(np.diff(axis), tiles.WIND_RES)
        assert axis[0] == low + 0.25 and axis[-1] == high - 0.25
