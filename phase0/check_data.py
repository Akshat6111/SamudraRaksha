"""Day-1 data check for SamudraRaksha.

Run:  python check_data.py
Prints OK / FAIL for each data source the project depends on.
"""

import json
import sys
import tempfile
import urllib.parse
import urllib.request

BOX = {"lat_min": 12, "lat_max": 22, "lon_min": 79, "lon_max": 90}
PT = (15.0, 85.0)  # a Bay of Bengal point
UA = {"User-Agent": "SamudraRaksha-student-project/0.1"}
results: list[bool] = []


def get_json(url: str) -> dict:
    """Fetch a URL and parse the JSON body."""
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode())


def report(name: str, ok: bool, detail: str) -> None:
    """Record one check result and print it."""
    results.append(ok)
    print(f"[{'OK' if ok else 'FAIL'}] {name}: {detail}")


# (a) NOAA Global Drifter Program, hourly, AWS Open Data (anonymous)
try:
    import s3fs
    import xarray as xr

    fs = s3fs.S3FileSystem(anon=True)
    store = s3fs.S3Map("noaa-oar-hourly-gdp-pds/latest/gdp-v2.01.1.zarr", s3=fs)
    ds = xr.open_zarr(store, consolidated=True)
    lat = ds["lat"]
    lon = ds["lon"]
    # Data is stored buoy by buoy, so a tail slice only covers a few buoys. Sample every
    # 1000th observation across the whole dataset instead and scale up to an estimate.
    step = 1000
    la = lat[::step].values
    lo = lon[::step].values
    in_box = (
        (la > BOX["lat_min"])
        & (la < BOX["lat_max"])
        & (lo > BOX["lon_min"])
        & (lo < BOX["lon_max"])
    )
    inside = int(in_box.sum())
    report(
        "NOAA buoys (AWS)",
        inside > 0,
        f"{lat.size:,} hourly obs total; ~{inside * step:,} in the demo box "
        f"(estimated from {la.size:,} samples, {inside:,} inside)",
    )
except Exception as e:  # noqa: BLE001
    report(
        "NOAA buoys (AWS)",
        False,
        f"{type(e).__name__}: {e}  -> fallback: clouddrift.datasets.gdp1h() or ERDDAP",
    )

# (b) Open-Meteo current FORECAST. Open-Meteo has no current history before 2026, so it is
# used only for live forecasts; training history comes from Copernicus (check f).
try:
    q = urllib.parse.urlencode(
        {
            "latitude": PT[0],
            "longitude": PT[1],
            "forecast_days": 2,
            "hourly": "ocean_current_velocity,ocean_current_direction",
        }
    )
    j = get_json(f"https://marine-api.open-meteo.com/v1/marine?{q}")
    v = [x for x in j["hourly"]["ocean_current_velocity"] if x is not None]
    unit = j["hourly_units"]["ocean_current_velocity"]
    report("Currents forecast (Open-Meteo)", len(v) > 0, f"{len(v)} hourly values, unit {unit}")
except Exception as e:  # noqa: BLE001
    report(
        "Currents forecast (Open-Meteo)",
        False,
        f"{type(e).__name__}: {e}  -> fallback: Copernicus analysis-forecast",
    )

# (c) ERA5 wind history
try:
    q = urllib.parse.urlencode(
        {
            "latitude": PT[0],
            "longitude": PT[1],
            "hourly": "wind_speed_10m,wind_direction_10m",
            "start_date": "2015-07-01",
            "end_date": "2015-07-02",
            "wind_speed_unit": "ms",
        }
    )
    j = get_json(f"https://archive-api.open-meteo.com/v1/archive?{q}")
    v = [x for x in j["hourly"]["wind_speed_10m"] if x is not None]
    report("Wind history (ERA5)", len(v) > 0, f"{len(v)} hourly values, max {max(v):.1f} m/s")
except Exception as e:  # noqa: BLE001
    report("Wind history (ERA5)", False, f"{type(e).__name__}: {e}")

# (d) Wave + current forecast
try:
    q = urllib.parse.urlencode(
        {
            "latitude": PT[0],
            "longitude": PT[1],
            "hourly": "wave_height,ocean_current_velocity",
            "forecast_days": 3,
        }
    )
    j = get_json(f"https://marine-api.open-meteo.com/v1/marine?{q}")
    v = [x for x in j["hourly"]["wave_height"] if x is not None]
    report("Wave forecast", len(v) > 0, f"{len(v)} hourly values, max wave {max(v):.1f} m")
except Exception as e:  # noqa: BLE001
    report("Wave forecast", False, f"{type(e).__name__}: {e}")

# (e) OpenDrift leeway table (US Coast Guard coefficients), read from the package file
# without installing OpenDrift
try:
    import glob
    import os
    import subprocess
    import zipfile

    tmp = tempfile.mkdtemp()
    subprocess.run(
        [sys.executable, "-m", "pip", "download", "--no-deps", "-q", "opendrift", "-d", tmp],
        check=True,
    )
    whl = glob.glob(os.path.join(tmp, "opendrift-*.whl"))[0]
    text = zipfile.ZipFile(whl).read("opendrift/models/OBJECTPROP.DAT").decode("latin1")
    wanted = ("FISHING-VESSEL-1", "SKIFF-1", "SKIFF-3")
    rows = [line.strip() for line in text.splitlines() if line.strip().startswith(wanted)]
    os.makedirs("../ml", exist_ok=True)
    with open("../api/sim/OBJECTPROP.DAT", "w", encoding="utf-8") as f:
        f.write(text)
    names = ", ".join(r.split()[0] for r in rows)
    report("Leeway table (OpenDrift)", len(rows) == 3, f"{names} (saved to api/sim/OBJECTPROP.DAT)")
except Exception as e:  # noqa: BLE001
    report(
        "Leeway table (OpenDrift)",
        False,
        f"{type(e).__name__}: {e}  -> fallback: copy the 3 rows by hand",
    )

# (f) Copernicus Marine SMOC currents: tiny 1-day, 1x1 degree subset near 15N 85E.
# Needs a one-time `copernicusmarine login` (credentials stay in the home folder).
try:
    import copernicusmarine
    import xarray as xr

    with tempfile.TemporaryDirectory() as out_dir:
        resp = copernicusmarine.subset(
            dataset_id="cmems_mod_glo_phy_anfc_merged-uv_PT1H-i",
            variables=["utotal", "vtotal"],
            minimum_longitude=84.5,
            maximum_longitude=85.5,
            minimum_latitude=14.5,
            maximum_latitude=15.5,
            start_datetime="2024-07-01T00:00:00",
            end_datetime="2024-07-01T23:00:00",
            output_directory=out_dir,
            overwrite=True,
            disable_progress_bar=True,
        )
        with xr.open_dataset(resp.file_path) as sub:
            good = int(sub["utotal"].notnull().sum())
            speed = float(((sub["utotal"] ** 2 + sub["vtotal"] ** 2) ** 0.5).max())
    report(
        "Currents (Copernicus SMOC)",
        good > 0,
        f"{good} non-empty hourly values, max speed {speed:.2f} m/s",
    )
except Exception as e:  # noqa: BLE001
    report(
        "Currents (Copernicus SMOC)",
        False,
        f"{type(e).__name__}: {e}  -> run `copernicusmarine login` first",
    )

print(
    "\nALL OK"
    if all(results)
    else "\nSome checks failed: see the fallbacks above and ask before continuing."
)
sys.exit(0 if all(results) else 1)
