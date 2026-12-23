"""Sea depth and distance to the coast, from the GLORYS static grid.

Run once from the repo root to download it:  python ml/geography.py
The grid never changes, so the live product can ship it.
"""

from pathlib import Path

import copernicusmarine
import numpy as np
import xarray as xr
from forcing_tiles import LAT_RANGE, LON_RANGE
from scipy.interpolate import RegularGridInterpolator
from scipy.spatial import cKDTree
from sim.geo import EARTH_RADIUS_KM

STATIC = Path(__file__).parent / "data" / "forcing" / "static" / "deptho.nc"
DATASET = "cmems_mod_glo_phy_my_0.083deg_static"


class Shore:
    """Bilinear sampling of distance to coast (km) and sea depth (m); both are 0 on land."""

    def __init__(self, lats: np.ndarray, lons: np.ndarray, depth: np.ndarray) -> None:
        """``depth`` is (lat, lon) in metres, NaN on land."""
        self.lats, self.lons = lats, lons
        land = ~np.isfinite(depth)
        if not land.any():
            raise ValueError("the grid has no land, so there is no coast to measure from")
        grid = _sphere(*np.meshgrid(lats, lons, indexing="ij"))
        chord, _ = cKDTree(grid[land]).query(grid)
        distance = 2 * EARTH_RADIUS_KM * np.arcsin(np.clip(chord / 2, 0, 1))
        self._coast = RegularGridInterpolator((lats, lons), distance)
        self._depth = RegularGridInterpolator((lats, lons), np.where(land, 0.0, depth))

    @classmethod
    def load(cls, path: Path = STATIC) -> "Shore":
        """Read the downloaded static grid."""
        with xr.open_dataset(path, engine="h5netcdf") as ds:
            depth = ds["deptho"].transpose("latitude", "longitude").values
            return cls(ds["latitude"].values.astype(float), ds["longitude"].values, depth)

    def sample(self, lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
        """(n, 2) of distance to coast and depth, holding the edge value outside the grid."""
        points = np.column_stack(
            [
                np.clip(np.asarray(lat, dtype=float), self.lats[0], self.lats[-1]),
                np.clip(np.asarray(lon, dtype=float), self.lons[0], self.lons[-1]),
            ]
        )
        return np.column_stack([self._coast(points), self._depth(points)])


def _sphere(lat: np.ndarray, lon: np.ndarray) -> np.ndarray:
    """Points on the unit sphere, shaped like the input with a last axis of 3."""
    lat, lon = np.radians(lat), np.radians(lon)
    return np.stack([np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.sin(lat)], axis=-1)


def main() -> None:
    """Download the static depth grid for the padded box."""
    STATIC.parent.mkdir(parents=True, exist_ok=True)
    copernicusmarine.subset(
        dataset_id=DATASET,
        variables=["deptho"],
        minimum_latitude=LAT_RANGE[0],
        maximum_latitude=LAT_RANGE[1],
        minimum_longitude=LON_RANGE[0],
        maximum_longitude=LON_RANGE[1],
        output_directory=STATIC.parent,
        output_filename=STATIC.name,
        overwrite=True,
        disable_progress_bar=True,
    )
    shore = Shore.load()
    print(f"saved {STATIC.stat().st_size / 1e6:.2f} MB, grid {len(shore.lats)} x {len(shore.lons)}")


if __name__ == "__main__":
    main()
