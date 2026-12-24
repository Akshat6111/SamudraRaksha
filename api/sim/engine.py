"""Drift one missing boat: where could it be, hour by hour?

Physics is current + leeway + noise. The with-track AI is added only when the boat's fixes pass
the rules in ``sim.track``. Honest limits: the AI has never been tested on a real boat, boat
search areas have no coverage check, and nothing longer than 72 h was evaluated.
"""

import json
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path

import numpy as np

from sim.boat_drift import boat_cloud
from sim.correction import GriddedCorrection, load, track_correction
from sim.forcing import Forcing
from sim.geo import EARTH_RADIUS_KM, inside_polygon
from sim.leeway import FISHING, JIBE_PER_HOUR
from sim.leeway import boat_type as read_boat_type
from sim.track import Fix, TrackRejectedError, past_day, track_inputs

MODELS = Path(__file__).parents[1] / "models"
EVALUATED_H = 72
MAX_H = 240
DEFAULT_PARTICLES = 5000
AI_GRID_DEG = 1 / 12
HOUR = np.timedelta64(1, "h")


@dataclass(frozen=True)
class Config:
    """Fitted numbers from ``models/settings.json``."""

    physics_noise: tuple[float, float]  # sigma m/s, memory h
    ai_noise: tuple[float, float]
    ai_features: tuple[str, ...]
    windage: float  # undrogued buoys
    models: Path = MODELS
    ai_grid_deg: float | None = AI_GRID_DEG  # None runs the model for every particle


@lru_cache
def load_config(folder: Path = MODELS) -> Config:
    """Read the settings the evaluation wrote."""
    settings = json.loads((folder / "settings.json").read_text(encoding="utf-8"))
    ai = settings["models"]["with_track"]
    physics = settings["physics"]["noise"]
    return Config(
        physics_noise=(physics["sigma"], physics["tau_h"]),
        ai_noise=(ai["noise"]["sigma"], ai["noise"]["tau_h"]),
        ai_features=tuple(ai["features"]),
        windage=settings["windage"]["undrogued"],
        models=folder,
    )


@lru_cache
def _boosters(folder: Path) -> list:
    return load(folder, "with_track")


@dataclass
class DriftResult:
    """Particle positions every hour, shaped (hours + 1, n); row 0 is the start."""

    times: np.ndarray
    lat: np.ndarray
    lon: np.ndarray
    weights: np.ndarray
    mode: str  # "physics" or "ai"
    reason: str
    land_share: float  # particles that passed over land; there is no beaching rule
    left_box_share: float  # particles that left the forcing box and used its edge value
    warnings: list[str] = field(default_factory=list)


def run_drift(
    start: tuple[float, float] | Sequence[tuple[float, float]],
    start_uncertainty: float,
    t0: datetime | np.datetime64,
    hours: int,
    boat_type: str = FISHING,
    n: int = DEFAULT_PARTICLES,
    track: Sequence[Fix] | None = None,
    *,
    forcing: Forcing,
    seed: int = 0,
    config: Config | None = None,
    jibe_per_hour: float = JIBE_PER_HOUR,
    start_window_h: int = 0,
) -> DriftResult:
    """Drift ``n`` particles for ``hours`` from ``t0`` (UTC).

    ``start`` is a (lat, lon) point, spread uniformly over a circle of ``start_uncertainty`` km,
    or a polygon of corners (the planned fishing area), sampled uniformly.

    ``start_window_h`` is for a start time that is unknown: each particle starts drifting at a
    random whole hour from ``t0`` to ``t0 + start_window_h`` and stays put until then. ``hours``
    still counts from ``t0``, the earliest possible start.
    """
    if not 1 <= hours <= MAX_H:
        raise ValueError(f"hours must be between 1 and {MAX_H}")
    if n < 2 or start_uncertainty < 0:
        raise ValueError("need at least 2 particles and a start uncertainty of 0 or more")
    if start_window_h < 0:
        raise ValueError("the start window cannot be negative")
    config = config or load_config()
    t0 = _utc(t0)
    rng = np.random.default_rng(seed)
    corners = np.asarray(start, dtype=float)
    point = corners.shape == (2,)
    lat0, lon0 = _start_points(corners, start_uncertainty, n, rng)
    # drawn only with a window, so a run with a known start is unchanged bit for bit
    release = t0 + rng.integers(0, start_window_h + 1, n) * HOUR if start_window_h else None
    forcing.require(t0, t0 + hours * HOUR)
    warnings: list[str] = []
    if hours > EVALUATED_H:
        warnings.append(f"not evaluated beyond {EVALUATED_H} h")
    if start_window_h:
        warnings.append("start time unknown, spread over the trip")

    base, mode, noise = None, "physics", config.physics_noise
    if track is None:
        reason = "no track given"
    elif start_window_h:
        reason = "AI not used: the start time is unknown"
    elif hours > EVALUATED_H:
        reason = f"runs longer than {EVALUATED_H} h use physics only"
    elif not point:
        reason = "AI not used: the start is an area, not the last drifting fix"
    else:
        try:
            day = past_day(track, *corners, t0)
        except TrackRejectedError as rejected:
            reason = f"AI not used: {rejected}"
        else:
            forcing.require(t0 - 24 * HOUR, t0 + hours * HOUR)
            inputs = track_inputs(
                forcing.current,
                forcing.wind,
                (np.array([day.lat]), np.array([day.lon])),
                (corners[:1], corners[1:]),
                np.array([t0]),
                read_boat_type(boat_type),
                config.windage,
            )["equivalent"][0]
            model = _boosters(config.models), config.ai_features, inputs, t0
            if config.ai_grid_deg is None:
                base = track_correction(*model)
            else:
                base = GriddedCorrection(*model, forcing.current, forcing.wind, config.ai_grid_deg)
            mode, noise = "ai", config.ai_noise
            reason = f"drifting fixes span {day.span_h:.0f} h"

    every_hour = tuple(range(1, hours + 1))
    got = boat_cloud(
        forcing.current,
        forcing.wind,
        lat0,
        lon0,
        np.repeat(t0, n),
        read_boat_type(boat_type),
        *noise,
        rng=rng,
        hours=every_hour,
        base=base,
        jibe_per_hour=jibe_per_hour,
        release=release,
    )
    lat = np.empty((hours + 1, n), dtype=np.float32)
    lon = np.empty((hours + 1, n), dtype=np.float32)
    lat[0], lon[0] = lat0, lon0
    for h in every_hour:
        lat[h], lon[h] = got.positions[h]
    return DriftResult(
        times=t0 + np.arange(hours + 1) * HOUR,
        lat=lat,
        lon=lon,
        weights=np.full(n, 1 / n),
        mode=mode,
        reason=reason,
        land_share=float(got.touched_land.mean()),
        left_box_share=float(got.left_box.mean()),
        warnings=warnings,
    )


def _utc(t: datetime | np.datetime64) -> np.datetime64:
    """A naive UTC ``datetime64``; aware datetimes are converted."""
    if isinstance(t, datetime) and t.tzinfo is not None:
        t = t.astimezone(UTC).replace(tzinfo=None)
    return np.datetime64(t, "ns")


def _start_points(
    corners: np.ndarray, radius_km: float, n: int, rng: np.random.Generator
) -> tuple[np.ndarray, np.ndarray]:
    """Uniform points over a circle round a point, or inside a polygon."""
    if corners.shape == (2,):
        distance = radius_km * np.sqrt(rng.random(n))
        angle = 2 * np.pi * rng.random(n)
        lat = corners[0] + np.degrees(distance * np.cos(angle) / EARTH_RADIUS_KM)
        east = distance * np.sin(angle) / (EARTH_RADIUS_KM * np.cos(np.radians(corners[0])))
        return lat, corners[1] + np.degrees(east)
    low, high = corners.min(axis=0), corners.max(axis=0)
    found = np.empty((0, 2))
    for _ in range(200):
        tries = low + (high - low) * rng.random((4 * n, 2))
        found = np.vstack([found, tries[inside_polygon(tries[:, 0], tries[:, 1], corners)]])
        if len(found) >= n:
            return found[:n, 0], found[:n, 1]
    raise ValueError("the start polygon has almost no area")
