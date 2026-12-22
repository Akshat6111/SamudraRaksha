"""Which live current source is closest to the current the models were trained on (GLORYS).

Run from the repo root:  python ml/check_live_current.py
Compares daily mean surface currents of Open-Meteo and of the Copernicus global
analysis-forecast against GLORYS, at sea points in the demo box, in 2026. These are each
source's archived values, not forecasts made days ahead, which would differ more.
Saves data/forcing/checks/live_current.json. The choice of source is made in Step 2.5.
"""

import json
import time
import urllib.parse
import urllib.request

import copernicusmarine
import numpy as np
import pandas as pd
import xarray as xr
from check_forcing import CHECKS, compare, glorys_cube

SOURCES = {
    "glorys": "cmems_mod_glo_phy_my_0.083deg_P1D-m",
    "copernicus_forecast": "cmems_mod_glo_phy-cur_anfc_0.083deg_P1D-m",
}
LATS = (13.0, 15.0, 17.0, 19.0, 20.5)
LONS = (81.0, 83.0, 85.0, 87.0, 89.0)
# two weeks in every other month, so each season is in
STARTS = ("2026-01-05", "2026-03-02", "2026-05-04", "2026-07-06", "2026-09-07", "2026-11-02")
DAYS = 14
TO_MS = {"km/h": 1 / 3.6, "m/s": 1.0}


def sea_points() -> list[tuple[float, float]]:
    """The check points that are at sea."""
    cube = glorys_cube()
    every = [(lat, lon) for lat in LATS for lon in LONS]
    sea = cube.is_sea(np.array([p[0] for p in every]), np.array([p[1] for p in every]))
    return [p for p, ok in zip(every, sea, strict=True) if ok]


def days(start: str) -> pd.DatetimeIndex:
    """The dates of one period."""
    return pd.date_range(start, periods=DAYS, freq="D")


def copernicus(dataset_id: str, start: str, points: list) -> np.ndarray:
    """Surface current (days, points, 2) of a Copernicus daily dataset, nearest cell."""
    dates = days(start)
    ds = copernicusmarine.open_dataset(
        dataset_id=dataset_id,
        variables=["uo", "vo"],
        minimum_latitude=min(LATS) - 0.1,
        maximum_latitude=max(LATS) + 0.1,
        minimum_longitude=min(LONS) - 0.1,
        maximum_longitude=max(LONS) + 0.1,
        minimum_depth=0.49402499198913574,
        maximum_depth=0.5,
        start_datetime=dates[0].isoformat(),
        end_datetime=dates[-1].isoformat(),
    )
    at = ds.isel(depth=0).sel(
        latitude=xr.DataArray([p[0] for p in points], dims="point"),
        longitude=xr.DataArray([p[1] for p in points], dims="point"),
        method="nearest",
    )
    at = at.sel(time=dates).load()
    return np.stack([at[v].transpose("time", "point").values for v in ("uo", "vo")], axis=-1)


def open_meteo(start: str, points: list) -> np.ndarray:
    """Daily mean current (days, points, 2) from Open-Meteo, cached so a rerun makes no calls."""
    cache = CHECKS / f"om_current_{start}.json"
    if cache.exists():
        body = json.loads(cache.read_text())
    else:
        query = urllib.parse.urlencode(
            {
                "latitude": ",".join(str(p[0]) for p in points),
                "longitude": ",".join(str(p[1]) for p in points),
                "start_date": start,
                "end_date": str(days(start)[-1].date()),
                "hourly": "ocean_current_velocity,ocean_current_direction",
            }
        )
        request = urllib.request.Request(
            f"https://marine-api.open-meteo.com/v1/marine?{query}",
            headers={"User-Agent": "student-project/0.1"},
        )
        with urllib.request.urlopen(request, timeout=60) as response:
            body = json.load(response)
        cache.write_text(json.dumps(body))
        time.sleep(2)
    out = []
    for place in body:
        hourly = place["hourly"]
        unit = TO_MS[place["hourly_units"]["ocean_current_velocity"]]
        speed = np.array(hourly["ocean_current_velocity"], dtype=float) * unit
        toward = np.radians(np.array(hourly["ocean_current_direction"], dtype=float))
        uv = np.column_stack([speed * np.sin(toward), speed * np.cos(toward)])
        out.append(uv.reshape(DAYS, 24, 2).mean(axis=1))  # a full day averages out the tide
    return np.stack(out, axis=1)


def main() -> None:
    """Fetch, compare and save."""
    CHECKS.mkdir(parents=True, exist_ok=True)
    points = sea_points()
    values: dict[str, list] = {"glorys": [], "copernicus_forecast": [], "open_meteo": []}
    for start in STARTS:
        print(f"fetching {start} ...", flush=True)
        for name, dataset_id in SOURCES.items():
            values[name].append(copernicus(dataset_id, start, points))
        values["open_meteo"].append(open_meteo(start, points))
    stacked = {n: np.concatenate(v).reshape(-1, 2) for n, v in values.items()}
    ok = np.logical_and.reduce([np.isfinite(v).all(axis=1) for v in stacked.values()])
    truth = stacked["glorys"][ok]
    results = {
        "points": len(points),
        "periods": list(STARTS),
        "days_per_period": DAYS,
        "point_days": int(ok.sum()),
        "mean_speed_glorys_ms": float(np.linalg.norm(truth, axis=1).mean()),
        "against_glorys": {
            n: compare(truth, stacked[n][ok]) for n in ("copernicus_forecast", "open_meteo")
        },
    }
    (CHECKS / "live_current.json").write_text(json.dumps(results, indent=2))
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
