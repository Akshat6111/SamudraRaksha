"""The sea-risk level, mirrored from ``web/lib/sea/risk.ts`` for the job's dry-run table.

The website decides the level a fisher sees. The limits are read from the same file, and both
are tested on the same cases (``web/lib/sea/cases.json``).
"""

import json
import math
from pathlib import Path

LIMITS = json.loads(
    (Path(__file__).resolve().parents[2] / "web" / "lib" / "sea" / "thresholds.json").read_text(
        encoding="utf-8"
    )
)


def round_up(value: float, places: int) -> float:
    """Round upwards, so a shown figure is never below the forecast's."""
    return math.ceil(value * 10**places - 1e-9) / 10**places


def level_of(wave_m: float, wind_kmh: float, gust_kmh: float) -> str:
    """``safe``, ``careful`` or ``danger`` for the worst values of the period."""
    wave = round_up(wave_m, 1)
    wind = round_up(max(wind_kmh, gust_kmh), 0)
    for level in ("danger", "careful"):
        if wave >= LIMITS[level]["waveM"] or wind >= LIMITS[level]["windKmh"]:
            return level
    return "safe"
