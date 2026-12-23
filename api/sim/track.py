"""Decide whether a boat's GPS fixes can feed the with-track AI, and build its inputs.

The model learned from buoys drifting for a day, so it is used only on fixes taken while the
boat was drifting. A boat is pushed by the wind more than a buoy, and the engine adds that push
itself, so it is first removed from the past velocity; otherwise it would count twice.
"""

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from sim.boat_drift import leeway_correction
from sim.drift import PAST_H, advect
from sim.features import velocity_between
from sim.forcing import GridSampler
from sim.geo import distance_km
from sim.leeway import BoatType, draw

HOUR = np.timedelta64(1, "h")
NEAR_PAST_H = 1.5  # training dropped gaps over 3 h, so a real fix is at most 1.5 h away
START_KM = 1.0
START_H = 5 / 60


@dataclass(frozen=True)
class Fix:
    """One saved GPS position, in UTC."""

    time: np.datetime64
    lat: float
    lon: float
    drifting: bool


@dataclass(frozen=True)
class PastDay:
    """Where the boat was 24 h before its last fix, and how long it has been drifting."""

    lat: float
    lon: float
    span_h: float


class TrackRejectedError(ValueError):
    """The fixes cannot feed the AI; the message says why."""


def past_day(fixes: Sequence[Fix], lat0: float, lon0: float, t0: np.datetime64) -> PastDay:
    """The position 24 h before ``t0``, from the latest unbroken run of drifting fixes."""
    ordered = sorted(fixes, key=lambda f: f.time)
    run: list[Fix] = []
    for fix in reversed(ordered):
        if not fix.drifting:
            break
        run.insert(0, fix)
    if not run:
        raise TrackRejectedError("the latest fix was not taken while drifting")
    last = run[-1]
    start_gap_h = abs((last.time - t0) / HOUR)
    if start_gap_h > START_H or distance_km(last.lat, last.lon, lat0, lon0) > START_KM:
        raise TrackRejectedError("the drift does not start at the last drifting fix")
    hours = np.array([(f.time - t0) / HOUR for f in run])
    span = float(hours[-1] - hours[0])
    if span < PAST_H - START_H:
        raise TrackRejectedError(f"drifting fixes span {span:.1f} h; {PAST_H} h are needed")
    if np.min(np.abs(hours + PAST_H)) > NEAR_PAST_H:
        raise TrackRejectedError(f"no fix within {NEAR_PAST_H} h of {PAST_H} h before the last one")
    lat = np.interp(-PAST_H, hours, [f.lat for f in run])
    lon = np.interp(-PAST_H, hours, [f.lon for f in run])
    return PastDay(float(lat), float(lon), span)


def physics_guess(
    current: GridSampler,
    wind: GridSampler,
    lat_past: np.ndarray,
    lon_past: np.ndarray,
    begin: np.ndarray,
    windage: float,
    kind: BoatType | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    """Where physics puts each case 24 h after ``begin``, starting from its past fix.

    With ``kind`` the wind push is that boat's average downwind leeway (its side is unknown),
    otherwise ``windage`` x wind.
    """
    correction, fraction = None, windage
    if kind is not None:
        mean = draw(kind, len(lat_past), np.random.default_rng(0), spread=False)
        correction, fraction = leeway_correction(mean, begin), 0.0
    got = advect(
        current,
        wind,
        lat_past,
        lon_past,
        begin,
        fraction,
        hours=(PAST_H,),
        correction=correction,
    )
    return got.positions[PAST_H]


def track_inputs(
    current: GridSampler,
    wind: GridSampler,
    past: tuple[np.ndarray, np.ndarray],
    start: tuple[np.ndarray, np.ndarray],
    t0: np.ndarray,
    kind: BoatType,
    windage: float,
) -> dict[str, np.ndarray]:
    """The AI's past velocity and error, built three ways, each (n, 4): past_u/v, err_u/v.

    ``equivalent``, the one the product uses, removes the boat's extra wind push from the track,
    so the model sees what a buoy would have done; ``raw`` keeps the boat's velocity but
    measures the error against its own leeway; ``unchanged`` treats the boat as a buoy.
    """
    begin = np.asarray(t0, dtype="datetime64[ns]") - PAST_H * HOUR
    moved = velocity_between(*past, *start)
    buoy = physics_guess(current, wind, *past, begin, windage)
    boat = physics_guess(current, wind, *past, begin, windage, kind)
    error_buoy = velocity_between(*buoy, *start)
    error_boat = velocity_between(*boat, *start)
    extra = velocity_between(*past, *boat) - velocity_between(*past, *buoy)
    return {
        "equivalent": np.hstack([moved - extra, error_boat]),
        "raw": np.hstack([moved, error_boat]),
        "unchanged": np.hstack([moved, error_buoy]),
    }
