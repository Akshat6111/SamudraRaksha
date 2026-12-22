"""Which tiles to request from Copernicus Marine, aligned to the server's storage chunks."""

from collections.abc import Iterator
from dataclasses import dataclass, replace

import numpy as np
import pandas as pd


@dataclass(frozen=True)
class Product:
    """A Copernicus dataset and the layout of its space-chunked (arco-time-series) store."""

    dataset_id: str
    version: str
    variables: tuple[str, str]
    origin: str  # first time stored
    lat0: float  # first grid latitude
    lon0: float
    res: float
    chunk_t: int  # time steps per server chunk
    chunk_y: int
    chunk_x: int
    step_h: int
    mb_per_chunk: float  # mean compressed size, sampled on 2026-12-22
    depth_m: float | None = None  # model level to take, for datasets that have depth


GLORYS = Product(
    "cmems_mod_glo_phy_my_0.083deg_P1D-m", "202311", ("uo", "vo"), "1993-01-01",
    -80.0, -180.0, 1 / 12, 2081, 16, 16, 24, 0.43, depth_m=0.49402499198913574,
)  # fmt: skip
WIND_NEW = Product(
    "cmems_obs-wind_glo_phy_my_l4_0.125deg_PT1H", "202211",
    ("eastward_wind", "northward_wind"), "2007-01-11",
    -89.9375, -179.9375, 0.125, 18567, 4, 4, 1, 0.347,
)  # fmt: skip
WIND_OLD = Product(
    "cmems_obs-wind_glo_phy_my_l4_0.25deg_PT1H", "202406",
    ("eastward_wind", "northward_wind"), "1994-06-01",
    -89.875, -179.875, 0.25, 17976, 4, 4, 1, 0.356,
)  # fmt: skip

SMOC = Product(
    "cmems_mod_glo_phy_anfc_merged-uv_PT1H-i", "202211", ("utotal", "vtotal"), "2020-11-01",
    -80.0, -180.0, 1 / 12, 4272, 16, 8, 1, 0.818, depth_m=0.49402499198913574,
)  # fmt: skip
# the GLORYS level nearest to the 15 m at which a drifter's drogue sits
GLORYS_15M = replace(GLORYS, depth_m=15.810072898864746)
# WAVERYS reanalysis; the chunk size is the toolbox's uncompressed figure, so an upper bound
WAVES = Product(
    "cmems_mod_glo_wav_my_0.2deg_PT3H-i", "202411", ("VSDX", "VSDY"), "1980-01-01",
    -89.8, -180.0, 0.2, 17720, 8, 4, 3, 4.3,
)  # fmt: skip
STOKES_SPAN = ("2005-05-22T00", "2021-12-05T21")
SMOC_MARGIN = 0.25  # degrees: the comparison only samples at buoy positions
# where the two wind products overlap, to compare them
WIND_CHECK_SPAN = ("2007-01-11T00", "2007-12-31T23")

# buoy box plus 1.5 degrees of margin
LAT_RANGE = (3.5, 24.5)
LON_RANGE = (76.5, 100.5)
WIND_RES = 0.5  # both wind products are block-averaged onto this grid
GLORYS_SPAN = ("2005-05-22", "2025-06-13")
# the gap between the two wind periods has no buoy data
WIND_SPANS = (
    (WIND_OLD, "2005-05-22T00", "2007-01-10T23"),
    (WIND_NEW, "2007-01-11T00", "2021-12-05T23"),
    (WIND_NEW, "2023-08-31T00", "2025-06-13T23"),
)


@dataclass(frozen=True)
class Tile:
    """One request to the server and one file on disk."""

    name: str
    product: Product
    start: pd.Timestamp
    end: pd.Timestamp
    lat: tuple[float, float]  # first and last cell centre to request
    lon: tuple[float, float]
    coarsen: int = 1  # block-average this many cells per side before saving

    def shape(self) -> tuple[int, int, int]:
        """(time, lat, lon) points as downloaded."""
        step = pd.Timedelta(hours=self.product.step_h)
        return (
            int((self.end - self.start) / step) + 1,
            round((self.lat[1] - self.lat[0]) / self.product.res) + 1,
            round((self.lon[1] - self.lon[0]) / self.product.res) + 1,
        )

    def raw_mb(self) -> float:
        """Size on disk as packed int16, before compression."""
        nt, ny, nx = self.shape()
        return nt * ny * nx * len(self.product.variables) * 2 / 1e6

    def network_mb(self) -> float:
        """Rough network read: the compressed server chunks this tile touches."""
        p = self.product
        _, ny, nx = self.shape()
        first = int((self.start - pd.Timestamp(p.origin)) / pd.Timedelta(hours=p.step_h))
        last = int((self.end - pd.Timestamp(p.origin)) / pd.Timedelta(hours=p.step_h))
        blocks = last // p.chunk_t - first // p.chunk_t + 1
        chunks = blocks * -(-ny // p.chunk_y) * -(-nx // p.chunk_x)
        return chunks * len(p.variables) * p.mb_per_chunk


def time_blocks(product: Product, start: str, end: str) -> Iterator[tuple[pd.Timestamp, ...]]:
    """Split a period at the server's time-chunk borders: (chunk number, start, end)."""
    origin = pd.Timestamp(product.origin)
    step = pd.Timedelta(hours=product.step_h)
    length = step * product.chunk_t
    first, last = pd.Timestamp(start), pd.Timestamp(end)
    for k in range((first - origin) // length, (last - origin) // length + 1):
        low = origin + k * length
        yield k, max(low, first), min(low + length - step, last)


def _chunk_span(low: float, high: float, origin: float, res: float, chunk: int) -> tuple[int, int]:
    """First and last server chunk that hold cells between ``low`` and ``high``."""
    first = int(np.ceil((low - origin) / res - 1e-6))
    last = int(np.floor((high - origin) / res + 1e-6))
    return first // chunk, last // chunk


def glorys_tiles(p: Product = GLORYS) -> list[Tile]:
    """GLORYS over the whole box."""
    return box_tiles(p, GLORYS_SPAN, "glorys")


def stokes_tiles() -> list[Tile]:
    """Stokes drift over the whole box."""
    return box_tiles(WAVES, STOKES_SPAN, "stokes")


def box_tiles(p: Product, span: tuple[str, str], prefix: str) -> list[Tile]:
    """Whole box, one tile per server time chunk and band of four latitude chunks."""
    y_first, y_last = _chunk_span(*LAT_RANGE, p.lat0, p.res, p.chunk_y)
    x_first, x_last = _chunk_span(*LON_RANGE, p.lon0, p.res, p.chunk_x)
    lon = (
        p.lon0 + x_first * p.chunk_x * p.res,
        p.lon0 + ((x_last + 1) * p.chunk_x - 1) * p.res,
    )
    tiles = []
    for k, start, end in time_blocks(p, *span):
        for y in range(y_first, y_last + 1, 4):
            top = min(y + 3, y_last)
            lat = (p.lat0 + y * p.chunk_y * p.res, p.lat0 + ((top + 1) * p.chunk_y - 1) * p.res)
            tiles.append(Tile(f"{prefix}_t{k}_y{y:03d}", p, start, end, lat, lon))
    return tiles


def glorys_15m_tiles() -> list[Tile]:
    """The same tiles at about 15 m depth."""
    return glorys_tiles(GLORYS_15M)


def wind_tiles(
    spans: tuple[tuple[Product, str, str], ...] = WIND_SPANS, prefix: str = "wind"
) -> list[Tile]:
    """Wind products in 2-degree latitude bands, to be averaged to 0.5 degrees."""
    tiles = []
    for p, first, last in spans:
        # request from a whole degree so that blocks match the server chunks and the 0.5 grid
        lat_low, lat_high = np.floor(LAT_RANGE[0]), np.ceil(LAT_RANGE[1])
        lon_low, lon_high = np.floor(LON_RANGE[0]), np.ceil(LON_RANGE[1])
        half = p.res / 2
        for k, start, end in time_blocks(p, first, last):
            for low in np.arange(lat_low, lat_high, 2.0):
                high = min(low + 2.0, lat_high)
                tiles.append(
                    Tile(
                        f"{prefix}_{start:%Y%m%d}_t{k}_lat{int(low):02d}",
                        p,
                        start,
                        end,
                        (float(low + half), float(high - half)),
                        (float(lon_low + half), float(lon_high - half)),
                        coarsen=round(WIND_RES / p.res),
                    )
                )
    return tiles


def wind_check_tiles() -> list[Tile]:
    """The older wind product over part of the newer one's period."""
    return wind_tiles(((WIND_OLD, *WIND_CHECK_SPAN),), "windold")


def smoc_tiles(buoys: pd.DataFrame) -> list[Tile]:
    """One window of hourly SMOC around each buoy segment that overlaps it."""
    p = SMOC
    rows = buoys[buoys["time"] >= pd.Timestamp(p.origin)]
    tiles = []
    for segment, part in rows.groupby("segment_id"):
        lat = _window(part["lat"], p.lat0, p.res)
        lon = _window(part["lon"], p.lon0, p.res)
        start = part["time"].min().floor("h")
        end = part["time"].max().ceil("h")
        tiles.append(Tile(f"smoc_{segment}", p, start, end, lat, lon))
    return tiles


def _window(values: pd.Series, origin: float, res: float) -> tuple[float, float]:
    """Cell centres that enclose the values plus the comparison margin."""
    low = np.floor((values.min() - SMOC_MARGIN - origin) / res)
    high = np.ceil((values.max() + SMOC_MARGIN - origin) / res)
    return float(origin + low * res), float(origin + high * res)
