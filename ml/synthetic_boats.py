"""Semi-synthetic boats made from real buoy tracks.

A boat's velocity is taken to be current + leeway + the current-model error that the buoy
really met in that hour. The error is the buoy's velocity minus current + buoy windage, so a
synthetic boat given buoy windage instead of leeway retraces the buoy.
"""

import numpy as np
import pandas as pd
import sim.track
from forcing import Cube, months, windows
from sim.boat_drift import leeway_correction
from sim.drift import EARTH_RADIUS_M, PAST_H, Correction, advect
from sim.leeway import BoatType, draw, jibes

FUTURE_H = 72
STEPS = PAST_H + FUTURE_H
HOUR = np.timedelta64(1, "h")
TRACK_COLUMNS = ["segment_id", "time", "lat", "lon"]


def track_matrix(tracks: pd.DataFrame, cases: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """Buoy lat and lon, (cases, STEPS + 1), hourly from ``t0`` - 24 h; NaN where missing."""
    position = tracks[TRACK_COLUMNS].set_index(["segment_id", "time"])
    hours = np.arange(-PAST_H, FUTURE_H + 1)
    times = cases["t0"].to_numpy()[:, None] + hours * HOUR
    wanted = pd.MultiIndex.from_arrays(
        [np.repeat(cases["segment_id"].to_numpy(), len(hours)), times.ravel()]
    )
    found = position.reindex(wanted)
    return tuple(found[c].to_numpy().reshape(times.shape) for c in ("lat", "lon"))


def model_error(
    current: Cube,
    wind: Cube,
    lat: np.ndarray,
    lon: np.ndarray,
    t0: np.ndarray,
    windage: float,
) -> np.ndarray:
    """Hourly (cases, STEPS, 2) m/s that current + ``windage`` x wind missed along each track."""
    mid_lat, mid_lon = (lat[:, :-1] + lat[:, 1:]) / 2, (lon[:, :-1] + lon[:, 1:]) / 2
    north = np.radians(np.diff(lat, axis=1)) * EARTH_RADIUS_M
    east = np.radians(np.diff(lon, axis=1)) * EARTH_RADIUS_M * np.cos(np.radians(mid_lat))
    observed = np.stack([east, north], axis=2) / 3600
    hours = np.arange(STEPS) - PAST_H
    when = np.asarray(t0, dtype="datetime64[ns]")[:, None] + hours * HOUR
    when = when + np.timedelta64(30, "m")
    out = np.empty_like(observed)
    frame = pd.DataFrame({"t0": np.asarray(t0, dtype="datetime64[ns]")})
    for part in months(frame, "t0"):
        rows = part.index.to_numpy()
        near = windows(current, wind, when[rows].min(), when[rows].max())
        values = []
        for cube in near:
            y = np.clip(mid_lat[rows].ravel(), cube.lats[0], cube.lats[-1])
            x = np.clip(mid_lon[rows].ravel(), cube.lons[0], cube.lons[-1])
            got = cube.sample(y, x, when[rows].ravel())
            values.append(np.stack([got[v] for v in cube.variables], axis=1))
        model = values[0] + windage * values[1]
        out[rows] = observed[rows] - model.reshape(len(rows), STEPS, 2)
    return out


def replay_error(
    error: np.ndarray, start: np.ndarray, base: Correction | None = None
) -> Correction:
    """``base`` plus the recorded error of the hour each path is in."""
    start = np.asarray(start, dtype="datetime64[ns]")

    def correction(lat, lon, when, current, wind):  # noqa: ANN001, ANN202
        hour = ((when - start) / HOUR).astype(int)
        out = error[np.arange(len(lat)), np.minimum(hour, error.shape[1] - 1)]
        return out if base is None else out + base(lat, lon, when, current, wind)

    return correction


def sail(
    current: Cube,
    wind: Cube,
    cases: pd.DataFrame,
    lat_start: np.ndarray,
    lon_start: np.ndarray,
    error: np.ndarray,
    kind: BoatType,
    spread: bool,
    seed: int,
) -> pd.DataFrame:
    """Cases whose past fix, start and truth come from synthetic boats of one type.

    ``lat_start`` is the buoy 24 h before ``t0``. Each boat takes one side of the wind.
    ``spread=False`` uses the table's average coefficients and no jibing.
    """
    n = len(cases)
    rng = np.random.default_rng(seed)
    order = rng.permutation(n)  # so a boat's side does not follow the order of the cases
    coefficients = draw(kind, n, rng, spread)
    for name in vars(coefficients):
        setattr(coefficients, name, getattr(coefficients, name)[order])
    sign = jibes(n, STEPS, rng) if spread else np.ones((n, STEPS))
    start = cases["t0"].to_numpy().astype("datetime64[ns]") - PAST_H * HOUR
    positions = []
    out = cases.copy()
    for part in months(pd.DataFrame({"t0": start}), "t0"):
        rows = part.index.to_numpy()
        mine = type(coefficients)(**{k: v[rows] for k, v in vars(coefficients).items()})
        near = windows(current, wind, start[rows].min(), start[rows].max() + STEPS * HOUR)
        got = advect(
            *near,
            lat_start[rows],
            lon_start[rows],
            start[rows],
            0.0,
            hours=(PAST_H, PAST_H + 24, PAST_H + 48, PAST_H + 72),
            correction=replay_error(
                error[rows], start[rows], leeway_correction(mine, start[rows], sign[rows])
            ),
        )
        positions.append((rows, got.positions))
    for lead, names in (
        (0, ("lat0", "lon0")),
        *((h, (f"lat{h}", f"lon{h}")) for h in (24, 48, 72)),
    ):
        for axis, name in enumerate(names):
            values = np.empty(n)
            for rows, got in positions:
                values[rows] = got[PAST_H + lead][axis]
            out[name] = values
    out["lat_past"], out["lon_past"] = lat_start, lon_start
    return out


def track_inputs(
    current: Cube, wind: Cube, cases: pd.DataFrame, kind: BoatType, windage: float
) -> dict[str, np.ndarray]:
    """``sim.track.track_inputs`` for many cases, one month of forcing at a time."""
    t0 = cases["t0"].to_numpy().astype("datetime64[ns]")
    ends = {name: cases[name].to_numpy() for name in ("lat_past", "lon_past", "lat0", "lon0")}
    out: dict[str, np.ndarray] = {}
    for part in months(pd.DataFrame({"t0": t0 - PAST_H * HOUR}), "t0"):
        rows = part.index.to_numpy()
        begin = part["t0"].to_numpy()
        near = windows(current, wind, begin.min(), begin.max() + PAST_H * HOUR)
        got = sim.track.track_inputs(
            *near,
            (ends["lat_past"][rows], ends["lon_past"][rows]),
            (ends["lat0"][rows], ends["lon0"][rows]),
            t0[rows],
            kind,
            windage,
        )
        for name, values in got.items():
            out.setdefault(name, np.empty((len(cases), 4)))[rows] = values
    return out
