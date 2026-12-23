"""The inputs of the correction models, built one way for both training and drifting.

Every feature is listed with where its value comes from in the live product. A feature with no
live source cannot be added to a model: ``build`` rejects it.
"""

import numpy as np

from sim.drift import EARTH_RADIUS_M, PAST_H

BASE = ("lat", "lon", "doy_sin", "doy_cos", "cur_u", "cur_v", "wind_u", "wind_v", "drogued")
PLACE = ("lat", "lon")
DEEP = ("deep_u", "deep_v")  # current near 15 m, where a drifter's drogue sits
TRACK = ("past_u", "past_v", "fix_age_h")
ERROR = ("err_u", "err_v")
STOKES = ("stokes_u", "stokes_v")  # drift caused by waves, which GLORYS leaves out
SHORE = ("coast_km", "depth_m")

LIVE_SOURCES = {
    "lat": "the particle's own position during the drift",
    "lon": "the particle's own position during the drift",
    "doy_sin": "the clock",
    "doy_cos": "the clock",
    "cur_u": "Copernicus global analysis-forecast surface current",
    "cur_v": "Copernicus global analysis-forecast surface current",
    "wind_u": "Open-Meteo forecast wind at 10 m",
    "wind_v": "Open-Meteo forecast wind at 10 m",
    "drogued": "always false for a boat",
    "stokes_u": "Copernicus global wave forecast, Stokes drift",
    "stokes_v": "Copernicus global wave forecast, Stokes drift",
    "coast_km": "a fixed grid shipped with the API",
    "depth_m": "a fixed grid shipped with the API",
    "deep_u": "always blank for a boat, so nothing has to be fetched",
    "deep_v": "always blank for a boat, so nothing has to be fetched",
    "past_u": "the boat's saved GPS fixes of the last 24 h",
    "past_v": "the boat's saved GPS fixes of the last 24 h",
    "fix_age_h": "time since the last GPS fix",
    "err_u": "a GPS fix 24 h before the last one, plus stored past current and wind",
    "err_v": "a GPS fix 24 h before the last one, plus stored past current and wind",
}


def velocity_between(
    from_lat: np.ndarray, from_lon: np.ndarray, to_lat: np.ndarray, to_lon: np.ndarray
) -> np.ndarray:
    """Mean velocity (n, 2) in m/s, east and north, of moves that took ``PAST_H`` hours."""
    seconds = PAST_H * 3600
    north = np.radians(np.asarray(to_lat) - from_lat) * EARTH_RADIUS_M
    middle = np.radians((np.asarray(to_lat) + from_lat) / 2)
    east = np.radians(np.asarray(to_lon) - from_lon) * EARTH_RADIUS_M * np.cos(middle)
    return np.column_stack([east, north]) / seconds


def build(
    names: tuple[str, ...],
    lat: np.ndarray,
    lon: np.ndarray,
    time: np.ndarray,
    current: np.ndarray,
    wind: np.ndarray,
    drogued: np.ndarray,
    deep: np.ndarray | None = None,
    past: np.ndarray | None = None,
    fix_age_h: np.ndarray | None = None,
    error: np.ndarray | None = None,
    stokes: np.ndarray | None = None,
    shore: np.ndarray | None = None,
) -> np.ndarray:
    """A feature matrix (rows, len(names)) in the order of ``names``.

    ``current``, ``wind``, ``deep``, ``past``, ``error`` and ``stokes`` are (n, 2) arrays of east
    and north; ``shore`` is (n, 2) of distance to coast (km) and sea depth (m).
    """
    unknown = [n for n in names if n not in LIVE_SOURCES]
    if unknown:
        raise ValueError(f"features without a live source: {unknown}")
    time = np.asarray(time, dtype="datetime64[ns]")
    day = (time - time.astype("datetime64[Y]")) / np.timedelta64(1, "D")
    angle = 2 * np.pi * day / 365.25
    drogued = np.asarray(drogued, dtype=bool)
    columns = {
        "lat": lat,
        "lon": lon,
        "doy_sin": np.sin(angle),
        "doy_cos": np.cos(angle),
        "cur_u": current[:, 0],
        "cur_v": current[:, 1],
        "wind_u": wind[:, 0],
        "wind_v": wind[:, 1],
        "drogued": drogued,
    }
    if deep is not None:
        columns["deep_u"] = np.where(drogued, deep[:, 0], np.nan)
        columns["deep_v"] = np.where(drogued, deep[:, 1], np.nan)
    if past is not None:
        columns["past_u"], columns["past_v"] = past[:, 0], past[:, 1]
    if fix_age_h is not None:
        columns["fix_age_h"] = fix_age_h
    if error is not None:
        columns["err_u"], columns["err_v"] = error[:, 0], error[:, 1]
    if stokes is not None:
        columns["stokes_u"], columns["stokes_v"] = stokes[:, 0], stokes[:, 1]
    if shore is not None:
        columns["coast_km"], columns["depth_m"] = shore[:, 0], shore[:, 1]
    return np.column_stack([np.asarray(columns[n], dtype=np.float32) for n in names])
