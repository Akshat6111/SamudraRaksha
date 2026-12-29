"""Recent and forecast 10 m wind from Open-Meteo (ECMWF IFS 0.25 degree), hourly.

The points are the 0.5 degree grid of the training wind. Open-Meteo counts every location, and
every 14 days of it, against its free limits (600 a minute, 5,000 an hour, 10,000 a day), so
the requests are paced.
"""

import time
from collections.abc import Callable
from datetime import date

import httpx
import numpy as np
from sim.forcing import ArrayCube

URL = "https://api.open-meteo.com/v1/forecast"
MODEL = "ecmwf_ifs025"
LATS = np.arange(3.75, 24.5, 0.5)
LONS = np.arange(76.75, 100.5, 0.5)
BATCH = 100  # locations in one request
PAUSE_S = 16.0  # between requests: about 560 counted calls a minute for 3 weeks of data
TRIES = 4
RETRY_WAIT_S = 65.0  # past the minute limit
# from GitHub's runners some connections time out; nothing was asked, so try again soon
CONNECT_TIMEOUT_S = 10.0
RECONNECT_WAIT_S = 5.0


def to_uv(speed: np.ndarray, from_deg: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """East and north parts of a wind given by its speed and the direction it comes from."""
    angle = np.radians(from_deg)
    return -speed * np.sin(angle), -speed * np.cos(angle)


def fetch(
    first: date,
    last: date,
    client: httpx.Client | None = None,
    sleep: Callable[[float], None] = time.sleep,
) -> ArrayCube:
    """Hourly wind from ``first`` 00:00 to ``last`` 23:00 UTC on the whole grid."""
    client = client or httpx.Client(timeout=httpx.Timeout(60, connect=CONNECT_TIMEOUT_S))
    lats, lons = (a.ravel() for a in np.meshgrid(LATS, LONS, indexing="ij"))
    places: list[dict] = []
    for start in range(0, len(lats), BATCH):
        if start:
            sleep(PAUSE_S)
        query = {
            "latitude": ",".join(f"{x:.2f}" for x in lats[start : start + BATCH]),
            "longitude": ",".join(f"{x:.2f}" for x in lons[start : start + BATCH]),
            "start_date": first.isoformat(),
            "end_date": last.isoformat(),
            "hourly": "wind_speed_10m,wind_direction_10m",
            "wind_speed_unit": "ms",
            "models": MODEL,
        }
        body = get_json(client, URL, query, sleep)
        places += body if isinstance(body, list) else [body]
    if len(places) != len(lats):
        raise ValueError(f"asked for {len(lats)} wind points and got {len(places)}")
    return _cube(places)


def get_json(
    client: httpx.Client, url: str, query: dict, sleep: Callable[[float], None]
) -> list | dict:
    """One Open-Meteo request, tried again past a rate limit or a lost connection."""
    for attempt in range(1, TRIES + 1):
        wait = RETRY_WAIT_S
        try:
            reply = client.get(url, params=query)
            if reply.status_code != 429 and reply.status_code < 500:
                reply.raise_for_status()
                return reply.json()
            problem = f"HTTP {reply.status_code}: {reply.text[:200]}"
        except (httpx.ConnectError, httpx.ConnectTimeout) as error:
            problem, wait = type(error).__name__, RECONNECT_WAIT_S
        except httpx.TransportError as error:
            problem = type(error).__name__
        if attempt < TRIES:
            print(f"Open-Meteo: {problem}; trying again in {wait:.0f} s", flush=True)
            sleep(wait)
    raise RuntimeError(f"Open-Meteo did not answer after {TRIES} tries: {problem}")


def _cube(places: list[dict]) -> ArrayCube:
    """Join the locations, which come in grid order; a missing value becomes NaN."""
    times = np.array(places[0]["hourly"]["time"], dtype="datetime64[ns]")
    speed, direction = (
        np.array([p["hourly"][name] for p in places], dtype=float).T
        for name in ("wind_speed_10m", "wind_direction_10m")
    )
    shape = (len(times), len(LATS), len(LONS))
    u, v = (np.round(a, 2).reshape(shape) for a in to_uv(speed, direction))
    return ArrayCube(times, LATS, LONS, {"u": u, "v": v}, step_h=1)
