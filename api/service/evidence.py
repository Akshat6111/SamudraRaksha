"""Apply a case's searches and sightings to one drift run.

Weights are always rebuilt from equal weights and all the evidence, so nothing is counted twice
and a newer run keeps the searches made before it.
"""

from dataclasses import dataclass
from datetime import UTC, datetime

import numpy as np
from sim.engine import DriftResult
from sim.search import apply_search, apply_sighting

from service.store import Evidence, Sortie

HOUR = np.timedelta64(1, "h")
HALF_HOUR = np.timedelta64(30, "m")


@dataclass
class Reweighted:
    """New particle weights, what to tell the user, and the items that could not be used."""

    weights: np.ndarray
    warnings: list[str]
    skipped: dict[str, str]  # item id -> why


def hour_index(run: DriftResult, when: datetime) -> int | None:
    """The run's row nearest to ``when``, or None if the run does not reach that time."""
    at = np.datetime64(when.astimezone(UTC).replace(tzinfo=None), "ns")
    if not run.times[0] - HALF_HOUR <= at <= run.times[-1] + HALF_HOUR:
        return None
    return int(np.clip(round(float((at - run.times[0]) / HOUR)), 0, len(run.times) - 1))


def reweight(run: DriftResult, evidence: Evidence) -> Reweighted:
    """Weights for ``run`` after all the evidence, applied in time order."""
    weights = np.full(run.lat.shape[1], 1 / run.lat.shape[1])
    warnings: list[str] = []
    skipped: dict[str, str] = {}
    items = [(item.done_at, item) for item in evidence.sorties]
    items += [(item.seen_at, item) for item in evidence.sightings]
    for when, item in sorted(items, key=lambda pair: pair[0]):
        h = hour_index(run, when)
        if h is None:
            skipped[item.id] = "its time is outside this drift run"
            continue
        lat, lon = run.lat[h], run.lon[h]
        if isinstance(item, Sortie):
            try:
                weights = apply_search(lat, lon, weights, item.area, item.pod)
            except ValueError as error:
                skipped[item.id] = str(error)
        else:
            update = apply_sighting(lat, lon, weights, item.lat, item.lon)
            weights = update.weights
            warnings += [w for w in update.warnings if w not in warnings]
    warnings += [f"report {key} was left out: {why}" for key, why in skipped.items()]
    return Reweighted(weights, warnings, skipped)
