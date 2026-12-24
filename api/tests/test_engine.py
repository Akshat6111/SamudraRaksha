"""Tests for run_drift and the track rules, on made-up uniform forcing."""

from dataclasses import replace
from datetime import datetime, timedelta, timezone

import numpy as np
import pytest
from sim.engine import load_config, run_drift
from sim.features import velocity_between
from sim.forcing import ArrayCube, Forcing, ForcingError, HistoricalForcing
from sim.geo import distance_km, inside_polygon
from sim.leeway import FISHING, boat_type
from sim.track import Fix, TrackRejectedError, past_day, track_inputs

HOUR = np.timedelta64(1, "h")
T0 = np.datetime64("2020-01-03T00", "ns")
TIMES = np.datetime64("2020-01-01T00", "ns") + np.arange(241) * HOUR
STILL = replace(load_config(), physics_noise=(0.0, 0.0))


def cube(east: float, north: float) -> ArrayCube:
    lats, lons = np.arange(5.0, 15.5, 0.5), np.arange(75.0, 95.5, 0.5)
    shape = (len(TIMES), len(lats), len(lons))
    data = {"u": np.full(shape, east), "v": np.full(shape, north)}
    return ArrayCube(TIMES, lats, lons, data, step_h=1)


def forcing(current: tuple = (0.0, 0.0), wind: tuple = (0.0, 0.0)) -> Forcing:
    return Forcing(cube(*current), cube(*wind))


def fixes(span_h: int, every_h: int = 1, drifting: bool = True) -> list[Fix]:
    """A track heading east that ends at 10 N, 85 E at T0."""
    return [
        Fix(T0 - h * HOUR, 10.0, 85.0 - 0.005 * h, drifting) for h in range(0, span_h + 1, every_h)
    ]


def test_no_current_and_no_wind_stays_put() -> None:
    got = run_drift((10.0, 85.0), 0.0, T0, 48, n=50, forcing=forcing(), config=STILL)
    np.testing.assert_array_equal(got.lat, np.full((49, 50), 10.0, dtype=np.float32))
    np.testing.assert_array_equal(got.lon, np.full((49, 50), 85.0, dtype=np.float32))
    assert got.mode == "physics" and got.reason == "no track given"
    assert got.weights.sum() == pytest.approx(1.0)


def test_a_uniform_current_moves_the_cloud_the_right_distance() -> None:
    got = run_drift((10.0, 85.0), 0.0, T0, 24, n=50, forcing=forcing((0.5, 0.0)), config=STILL)
    moved = distance_km(10.0, 85.0, got.lat[-1], got.lon[-1])
    assert moved == pytest.approx(np.full(50, 43.2), rel=1e-3)
    assert (got.lon[-1] > 85).all()


def test_the_start_is_spread_over_the_circle() -> None:
    got = run_drift((10.0, 85.0), 5.0, T0, 1, n=2000, forcing=forcing())
    out = distance_km(10.0, 85.0, got.lat[0], got.lon[0])
    assert out.max() < 5.001
    assert (out < 5 / np.sqrt(2)).mean() == pytest.approx(0.5, abs=0.05)


def test_a_polygon_start_stays_inside_the_polygon() -> None:
    area = [(10.0, 85.0), (10.4, 85.0), (10.0, 85.4)]
    got = run_drift(area, 0.0, T0, 1, n=500, forcing=forcing(), track=fixes(30))
    assert inside_polygon(got.lat[0], got.lon[0], area).all()
    assert got.mode == "physics" and "area" in got.reason


def test_forcing_that_does_not_cover_the_drift_is_refused() -> None:
    with pytest.raises(ForcingError, match="needs"):
        run_drift((10.0, 85.0), 0.0, TIMES[-2], 24, n=10, forcing=forcing())


def test_aware_datetimes_are_read_as_utc() -> None:
    india = timezone(timedelta(hours=5, minutes=30))
    got = run_drift(
        (10.0, 85.0), 0.0, datetime(2020, 1, 3, 5, 30, tzinfo=india), 1, n=10, forcing=forcing()
    )
    assert got.times[0] == T0


def test_drifting_fixes_of_exactly_24_h_turn_the_ai_on() -> None:
    got = run_drift((10.0, 85.0), 0.0, T0, 24, n=100, track=fixes(24), forcing=forcing((0.2, 0.0)))
    assert got.mode == "ai" and "24 h" in got.reason


@pytest.mark.parametrize(
    ("track", "why"),
    [
        (fixes(30, drifting=False), "not taken while drifting"),
        (fixes(23), "span"),
        ([f for f in fixes(30) if not 21 <= (T0 - f.time) / HOUR <= 27], "within"),
        (fixes(30)[1:], "does not start"),
        # a spell of motoring breaks the run, even with drifting fixes before it
        (fixes(30)[:10] + [Fix(T0 - 10 * HOUR, 10.0, 84.95, False)] + fixes(30)[11:], "span"),
    ],
)
def test_the_ai_is_refused(track: list[Fix], why: str) -> None:
    with pytest.raises(TrackRejectedError, match=why):
        past_day(track, 10.0, 85.0, T0)
    got = run_drift((10.0, 85.0), 0.0, T0, 6, n=10, track=track, forcing=forcing())
    assert got.mode == "physics" and why in got.reason


def test_longer_than_72_h_uses_physics_and_warns() -> None:
    got = run_drift((10.0, 85.0), 0.0, T0, 96, n=10, track=fixes(30), forcing=forcing())
    assert got.mode == "physics"
    assert got.warnings == ["not evaluated beyond 72 h"]


def test_an_unknown_start_time_spreads_the_cloud_along_the_path() -> None:
    east = forcing((0.5, 0.0))  # 1.8 km an hour
    got = run_drift(
        (10.0, 85.0), 0.0, T0, 24, n=2000, forcing=east, config=STILL, start_window_h=12
    )
    still = run_drift((10.0, 85.0), 0.0, T0, 24, n=2000, forcing=forcing(), config=STILL)
    moved = distance_km(10.0, 85.0, got.lat[-1], got.lon[-1])
    hours = np.rint(moved / 1.8).astype(int)  # hours each particle has drifted
    assert np.unique(hours).tolist() == list(range(12, 25))
    assert (got.warnings, still.warnings) == (["start time unknown, spread over the trip"], [])


def test_a_particle_does_not_move_before_it_starts() -> None:
    east = forcing((0.5, 0.0), (5.0, 0.0))
    got = run_drift((10.0, 85.0), 0.0, T0, 12, n=500, forcing=east, start_window_h=12)
    waiting = (got.lon == got.lon[0]) & (got.lat == got.lat[0])
    assert waiting[1].mean() == pytest.approx(12 / 13, abs=0.04)
    assert waiting[12].mean() == pytest.approx(1 / 13, abs=0.04)
    assert (waiting[1:] <= waiting[:-1]).all()  # once moving, never back at the start


def test_no_window_leaves_the_run_unchanged() -> None:
    east = forcing((0.3, 0.1), (4.0, 2.0))
    a = run_drift((10.0, 85.0), 1.0, T0, 24, n=100, forcing=east)
    b = run_drift((10.0, 85.0), 1.0, T0, 24, n=100, forcing=east, start_window_h=0)
    np.testing.assert_array_equal(a.lat, b.lat)
    np.testing.assert_array_equal(a.lon, b.lon)


def test_a_window_that_takes_the_run_past_72_h_is_physics_only() -> None:
    got = run_drift((10.0, 85.0), 0.0, T0, 96, n=10, forcing=forcing(), start_window_h=48)
    assert got.mode == "physics"
    assert got.warnings == ["not evaluated beyond 72 h", "start time unknown, spread over the trip"]


def test_the_ai_is_not_used_with_an_unknown_start_time() -> None:
    got = run_drift(
        (10.0, 85.0), 0.0, T0, 24, n=10, track=fixes(30), forcing=forcing(), start_window_h=6
    )
    assert got.mode == "physics" and "start time" in got.reason


def test_the_past_position_is_interpolated() -> None:
    day = past_day(fixes(30, every_h=5), 10.0, 85.0, T0)
    assert day.lon == pytest.approx(85.0 - 0.12)
    assert day.span_h == pytest.approx(30)


def test_the_boats_extra_wind_push_is_removed_from_the_past_velocity() -> None:
    cubes = cube(0.2, 0.1), cube(3.0, 6.0)
    past = np.array([9.9]), np.array([84.8])
    start = np.array([10.0]), np.array([85.0])
    kind, windage = boat_type(FISHING), 0.009
    got = track_inputs(*cubes, past, start, np.array([T0]), kind, windage)
    wind = np.array([3.0, 6.0])
    push = kind.downwind[0] / 100 * wind + kind.downwind[1] / 100 * wind / np.linalg.norm(wind)
    moved = velocity_between(*past, *start)[0]
    np.testing.assert_allclose(got["raw"][0, :2], moved)
    np.testing.assert_allclose(got["equivalent"][0, :2], moved - (push - windage * wind), rtol=0.02)


def test_forcing_files_round_trip(tmp_path) -> None:  # noqa: ANN001
    path = tmp_path / "f.npz"
    Forcing(cube(0.5, -0.5), cube(3.0, 4.0)).save(path)
    loaded = HistoricalForcing.load(path)
    assert loaded.wind.sample(10.0, 85.0, T0)["v"][0] == 4.0
    loaded.require(TIMES[0], TIMES[-1])
    with pytest.raises(ForcingError, match="historical current"):
        loaded.require(TIMES[0] - HOUR, TIMES[-1])


def test_the_gridded_ai_stays_close_to_the_per_particle_one() -> None:
    options = {"track": fixes(30), "forcing": forcing((0.2, 0.1), (3.0, 6.0)), "n": 500}
    exact = replace(load_config(), ai_grid_deg=None)
    a = run_drift((10.0, 85.0), 1.0, T0, 24, config=exact, **options)
    b = run_drift((10.0, 85.0), 1.0, T0, 24, **options)
    assert a.mode == b.mode == "ai"
    assert distance_km(a.lat[-1], a.lon[-1], b.lat[-1], b.lon[-1]).mean() < 1.0
