"""Tests for the forcing sampler, on small made-up cubes and on the downloaded data."""

from pathlib import Path

import numpy as np
import pandas as pd
import pytest
import xarray as xr
from forcing import GLORYS_OFFSET_H, Cube
from forcing_tiles import GLORYS, SMOC, WIND_NEW, glorys_tiles, smoc_tiles, wind_tiles

DATA = Path(__file__).parents[1] / "data"
LATS = np.array([10.0, 10.5, 11.0, 11.5])
LONS = np.array([80.0, 80.5, 81.0])
DAYS = pd.date_range("2020-01-01", periods=4, freq="D")


def field(t: int, y: int, x: int) -> float:
    """A different, linear value at every grid point."""
    return 100.0 * t + 10.0 * y + x


def write(path: Path, days: pd.DatetimeIndex, rows: slice, land: tuple[int, int] | None) -> Path:
    t0 = DAYS.get_loc(days[0])
    values = np.array(
        [
            [[field(t0 + t, y, x) for x in range(len(LONS))] for y in range(len(LATS))[rows]]
            for t in range(len(days))
        ]
    )
    if land:
        values[:, land[0], land[1]] = np.nan
    dims = ("time", "latitude", "longitude")
    coords = {"time": days, "latitude": LATS[rows], "longitude": LONS}
    xr.Dataset({"uo": (dims, values)}, coords).to_netcdf(path, engine="h5netcdf")
    return path


@pytest.fixture
def cube(tmp_path: Path) -> Cube:
    """Four tiles: two time blocks by two latitude bands, with one land cell at (0, 0)."""
    paths = [
        write(tmp_path / f"{i}{j}.nc", days, rows, (0, 0) if j == 0 else None)
        for i, days in enumerate((DAYS[:2], DAYS[2:]))
        for j, rows in enumerate((slice(0, 2), slice(2, 4)))
    ]
    return Cube(paths, ("uo",), step_h=24)


def value(cube: Cube, lat: float, lon: float, time: str) -> float:
    return float(cube.sample(lat, lon, np.datetime64(time))["uo"][0])


def test_grid_point_returns_stored_value(cube: Cube) -> None:
    assert value(cube, 10.5, 80.5, "2020-01-02") == field(1, 1, 1)


def test_last_grid_point_is_inside(cube: Cube) -> None:
    assert value(cube, 11.5, 81.0, "2020-01-04") == field(3, 3, 2)


def test_halfway_in_space_and_time_across_tile_borders(cube: Cube) -> None:
    assert value(cube, 10.75, 80.75, "2020-01-02T12") == pytest.approx(field(1.5, 1.5, 1.5))


def test_land_takes_the_nearest_sea_value(cube: Cube) -> None:
    got = value(cube, 10.0, 80.0, "2020-01-01")
    assert got in (field(0, 0, 1), field(0, 1, 0))
    assert not cube.is_sea(10.0, 80.0)[0]


@pytest.mark.parametrize(
    "point", [(9.0, 80.5, "2020-01-02"), (10.5, 90.0, "2020-01-02"), (10.5, 80.5, "2021-01-01")]
)
def test_outside_the_stored_data_raises(cube: Cube, point: tuple[float, float, str]) -> None:
    with pytest.raises(ValueError, match="outside"):
        value(cube, *point)


def test_gap_in_time_raises(tmp_path: Path) -> None:
    paths = [
        write(tmp_path / "a.nc", DAYS[:1], slice(0, 4), None),
        write(tmp_path / "b.nc", DAYS[3:], slice(0, 4), None),
    ]
    cube = Cube(paths, ("uo",), step_h=24)
    assert value(cube, 10.5, 80.5, "2020-01-04") == field(3, 1, 1)
    with pytest.raises(ValueError, match="gap"):
        value(cube, 10.5, 80.5, "2020-01-02")


def test_window_returns_the_same_values_as_the_full_cube(cube: Cube) -> None:
    window = cube.window(np.datetime64("2020-01-02T06"), np.datetime64("2020-01-02T18"))
    assert len(window.times) == 2  # the days either side of the window
    for point in [(10.75, 80.75, "2020-01-02T12"), (10.0, 80.0, "2020-01-03T00")]:
        assert value(window, *point) == value(cube, *point)
    with pytest.raises(ValueError, match="outside"):
        value(window, 10.5, 80.5, "2020-01-04")


def test_daily_mean_is_placed_at_midday(tmp_path: Path) -> None:
    path = write(tmp_path / "a.nc", DAYS, slice(0, 4), None)
    cube = Cube([path], ("uo",), step_h=24, offset_h=GLORYS_OFFSET_H)
    assert value(cube, 10.0, 80.0, "2020-01-02T12") == field(1, 0, 0)
    assert value(cube, 10.0, 80.0, "2020-01-02T00") == pytest.approx(field(0.5, 0, 0))


def test_tiles_start_and_end_on_server_chunk_borders() -> None:
    for tile in glorys_tiles():
        first = round((tile.lat[0] - GLORYS.lat0) / GLORYS.res)
        assert first % GLORYS.chunk_y == 0
        assert tile.shape()[1] % GLORYS.chunk_y == 0
    for tile in wind_tiles():
        assert tile.shape()[1] % tile.coarsen == 0
        assert tile.shape()[2] % tile.coarsen == 0


def test_tiles_leave_no_time_gap_within_a_period() -> None:
    bands = {t.lat for t in wind_tiles() if t.product is WIND_NEW}
    for lat in bands:
        spans = sorted((t.start, t.end) for t in wind_tiles() if t.lat == lat)
        gaps = [b[0] - a[1] for a, b in zip(spans, spans[1:], strict=False)]
        assert sum(gap != pd.Timedelta("1h") for gap in gaps) == 1  # only 2021-12 to 2023-08


@pytest.mark.parametrize(
    ("part", "tiles", "variables", "step_h", "offset_h"),
    [
        ("currents", glorys_tiles, ("uo", "vo"), 24, GLORYS_OFFSET_H),
        ("wind", wind_tiles, ("eastward_wind", "northward_wind"), 1, 0),
    ],
)
def test_every_buoy_position_has_forcing(part, tiles, variables, step_h, offset_h) -> None:
    paths = [DATA / "forcing" / part / f"{t.name}.nc" for t in tiles()]
    buoys = [DATA / name for name in ("buoys_bob.parquet", "buoys_bob_recent_6h.parquet")]
    if not all(p.exists() for p in paths + buoys):
        pytest.skip(f"{part} or buoy files are not all downloaded")
    cube = Cube(paths, variables, step_h=step_h, offset_h=offset_h)
    for path in buoys:
        rows = pd.read_parquet(path, columns=["time", "lat", "lon"])
        got = cube.sample(rows["lat"].values, rows["lon"].values, rows["time"].values)
        for name in variables:
            assert np.isfinite(got[name]).all(), f"{name} has gaps at {path.name} positions"


def test_smoc_window_encloses_the_buoy_after_smoc_begins() -> None:
    buoys = pd.DataFrame(
        {
            "segment_id": "7_0",
            "time": pd.to_datetime(["2020-10-01 00:00", "2021-01-01 00:00", "2021-01-02 05:00"]),
            "lat": [6.0, 12.01, 12.6],
            "lon": [80.0, 85.02, 85.9],
        }
    )
    (tile,) = smoc_tiles(buoys)
    assert tile.start == pd.Timestamp("2021-01-01")
    assert tile.lat[0] <= 12.01 - 0.25 and tile.lat[1] >= 12.6 + 0.25
    assert tile.lat[0] > 11  # the 2020-10 position is before SMOC starts
    assert ((tile.lat[0] - SMOC.lat0) / SMOC.res) == pytest.approx(
        round((tile.lat[0] - SMOC.lat0) / SMOC.res)
    )
    assert tile.network_mb() > 0


@pytest.mark.parametrize(
    ("part", "variables"),
    [("currents", ("uo", "vo")), ("wind", ("eastward_wind", "northward_wind"))],
)
def test_sea_cells_never_have_gaps(part: str, variables: tuple[str, str]) -> None:
    files = sorted((DATA / "forcing" / part).glob("*.nc"))
    if not files:
        pytest.skip(f"{part} is not downloaded")
    for path in files:
        with xr.open_dataset(path, engine="h5netcdf") as ds:
            for name in variables:
                finite = np.isfinite(ds[name].values)
                assert (finite == finite[0]).all(), f"{name} has gaps in {path.name}"
