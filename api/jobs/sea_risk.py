"""Scheduled job: each harbour's wave, wind and gust forecast for the sea-risk card.

Run from ``api/``:  python -m jobs.sea_risk [--dry-run] [--table FILE]
Needs ``SUPABASE_URL`` and ``SUPABASE_SECRET_KEY`` (not for a dry run). The forecast is
Open-Meteo's, with no key. Each hour keeps the highest value of two models at three points at
sea (``sea_points.csv``). If anything is missing or unbelievable, nothing is saved, so the
website keeps the older forecast and drops it once it is too old.
"""

import argparse
import csv
import os
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import numpy as np

from jobs.sea_level import LIMITS, level_of, round_up
from jobs.wind import CONNECT_TIMEOUT_S, get_json

POINTS = Path(__file__).with_name("sea_points.csv")
WAVE_URL = "https://marine-api.open-meteo.com/v1/marine"
WIND_URL = "https://api.open-meteo.com/v1/forecast"
WAVE_MODELS = ("ecmwf_wam", "meteofrance_wave")
WIND_MODELS = ("ecmwf_ifs025", "gfs_global")
DAYS = 3
HOURS = DAYS * 24
SNAP_DEG = 0.4  # a model cell further than this from the point asked for is not that place


@dataclass(frozen=True)
class Point:
    """One place at sea where a harbour's forecast is read."""

    harbour: str
    lat: float
    lon: float


@dataclass(frozen=True)
class Forecast:
    """A harbour's hourly worst values from ``starts_at``."""

    harbour: str
    starts_at: datetime
    wave_m: np.ndarray
    wind_kmh: np.ndarray
    gust_kmh: np.ndarray


def read_points(path: Path = POINTS) -> list[Point]:
    """The sea points, harbour by harbour."""
    with path.open(encoding="utf-8") as file:
        return [
            Point(row["harbour"], float(row["lat"]), float(row["lon"]))
            for row in csv.DictReader(file)
        ]


def fetch(
    points: list[Point],
    now: datetime,
    client: httpx.Client | None = None,
    sleep: Callable[[float], None] = time.sleep,
) -> list[Forecast]:
    """Ask for waves and wind at every point; raise ``ValueError`` unless all of it is there."""
    client = client or httpx.Client(timeout=httpx.Timeout(60, connect=CONNECT_TIMEOUT_S))
    start = now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    place = {
        "latitude": ",".join(f"{p.lat:.3f}" for p in points),
        "longitude": ",".join(f"{p.lon:.3f}" for p in points),
        "forecast_days": str(DAYS),
        "cell_selection": "sea",
        "timezone": "GMT",
    }
    waves = get_json(
        client,
        WAVE_URL,
        place | {"hourly": "wave_height", "models": ",".join(WAVE_MODELS)},
        sleep,
    )
    winds = get_json(
        client,
        WIND_URL,
        place
        | {
            "hourly": "wind_speed_10m,wind_gusts_10m",
            "models": ",".join(WIND_MODELS),
            "wind_speed_unit": "kmh",
        },
        sleep,
    )
    wave = _highest(waves, points, start, "wave_height", WAVE_MODELS, "waveM")
    wind = _highest(winds, points, start, "wind_speed_10m", WIND_MODELS, "windKmh")
    gust = _highest(winds, points, start, "wind_gusts_10m", WIND_MODELS, "windKmh")

    out = []
    for harbour in dict.fromkeys(p.harbour for p in points):
        mine = [i for i, p in enumerate(points) if p.harbour == harbour]
        out.append(
            Forecast(
                harbour,
                start,
                wave[mine].max(axis=0),
                wind[mine].max(axis=0),
                gust[mine].max(axis=0),
            )
        )
    return out


def _highest(
    reply: list | dict,
    points: list[Point],
    start: datetime,
    name: str,
    models: tuple[str, ...],
    kind: str,
) -> np.ndarray:
    """(points, hours): the higher of the models' values, after every check."""
    places = reply if isinstance(reply, list) else [reply]
    if len(places) != len(points):
        raise ValueError(f"asked for {len(points)} points and got {len(places)}")
    hours = [f"{start + timedelta(hours=i):%Y-%m-%dT%H:%M}" for i in range(HOURS)]
    values = []
    for point, place in zip(points, places, strict=True):
        where = f"{point.harbour} ({point.lat}, {point.lon})"
        away = max(abs(place["latitude"] - point.lat), abs(place["longitude"] - point.lon))
        if away > SNAP_DEG:
            raise ValueError(f"{where}: the model cell is {away:.2f} degrees away")
        hourly = place["hourly"]
        if hourly["time"] != hours:
            raise ValueError(f"{where}: the hours are not the {HOURS} from {hours[0]}")
        rows = np.array([hourly[f"{name}_{model}"] for model in models], dtype=float)
        most = LIMITS["believable"][kind]
        if rows.shape != (len(models), HOURS) or not ((rows >= 0) & (rows <= most)).all():
            raise ValueError(f"{where}: {name} has missing or unbelievable values")
        values.append(rows.max(axis=0))
    return np.array(values)


def table(forecasts: list[Forecast], now: datetime) -> str:
    """The worst of the next 24 hours for each harbour, as a Markdown table."""
    lines = [
        "| Harbour | Waves (m) | Wind (km/h) | Gusts (km/h) | Level |",
        "|---|---|---|---|---|",
    ]
    for f in forecasts:
        since = (now - f.starts_at) / timedelta(hours=1)
        window = slice(int(since // 1), int(np.ceil(since)) + LIMITS["windowHours"] + 1)
        wave, wind, gust = (float(a[window].max()) for a in (f.wave_m, f.wind_kmh, f.gust_kmh))
        lines.append(
            f"| {f.harbour} | {round_up(wave, 1):.1f} | {round_up(wind, 0):.0f} | "
            f"{round_up(gust, 0):.0f} | {level_of(wave, wind, gust).upper()} |"
        )
    return "\n".join(lines)


def upload(
    forecasts: list[Forecast],
    made_at: datetime,
    url: str,
    key: str,
    client: httpx.Client | None = None,
) -> None:
    """Replace every harbour's row in one request, so it is all saved or none of it."""
    client = client or httpx.Client(timeout=60)
    base = f"{url.rstrip('/')}/rest/v1"
    headers = {"apikey": key}
    reply = client.get(f"{base}/harbours", params={"select": "id,name"}, headers=headers)
    reply.raise_for_status()
    ids = {row["name"]: row["id"] for row in reply.json()}
    unknown = [f.harbour for f in forecasts if f.harbour not in ids]
    if unknown:
        raise ValueError(f"harbours not in the database: {', '.join(unknown)}")
    missing = sorted(set(ids) - {f.harbour for f in forecasts})
    if missing:
        print(f"no sea points for: {', '.join(missing)}")
    rows = [
        {
            "harbour_id": ids[f.harbour],
            "made_at": made_at.isoformat(),
            "starts_at": f.starts_at.isoformat(),
            "wave_m": np.round(f.wave_m, 2).tolist(),
            "wind_kmh": np.round(f.wind_kmh, 1).tolist(),
            "gust_kmh": np.round(f.gust_kmh, 1).tolist(),
        }
        for f in forecasts
    ]
    client.post(
        f"{base}/sea_forecasts",
        params={"on_conflict": "harbour_id"},
        headers=headers | {"Prefer": "resolution=merge-duplicates,return=minimal"},
        json=rows,
    ).raise_for_status()


def main() -> None:
    """Fetch, check, then print or upload."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="do not upload")
    parser.add_argument("--table", type=Path, help="also write the table to this file")
    args = parser.parse_args()
    if not args.dry_run:  # fail on a missing setting before asking for anything
        url, key = os.environ["SUPABASE_URL"], os.environ["SUPABASE_SECRET_KEY"]
    now = datetime.now(UTC)
    forecasts = fetch(read_points(), now)
    text = table(forecasts, now)
    print(text)
    if args.table:
        args.table.write_text(
            f"# Sea-risk dry run, {now:%d %b %Y %H:%M} UTC\n\n"
            "A snapshot of one run of `python -m jobs.sea_risk --dry-run`: the worst of the next "
            "24 hours at each harbour. It goes out of date within hours.\n"
            "Not an official warning — check INCOIS / IMD.\n\n"
            f"{text}\n",
            encoding="utf-8",
            newline="\n",
        )
    if args.dry_run:
        print("dry run: nothing saved")
        return
    upload(forecasts, now, url, key)
    print(f"saved {len(forecasts)} harbours")


if __name__ == "__main__":
    main()
