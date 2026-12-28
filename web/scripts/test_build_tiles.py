"""Tests for the tile maths and the MBTiles layout."""

import sqlite3
from pathlib import Path

from build_tiles import depth_tiles, tile_of, tiles_for, write_mbtiles


def test_tile_of_known_points() -> None:
    assert tile_of(0.0, 0.0, 1) == (1, 1)
    # Kakinada at zoom 8
    assert tile_of(82.25, 16.96, 8) == (186, 115)


def test_tile_of_stays_inside_the_world() -> None:
    assert tile_of(180.0, -89.0, 3) == (7, 7)
    assert tile_of(-180.0, 89.0, 3) == (0, 0)


def test_tiles_for_the_world() -> None:
    assert len(tiles_for((-180.0, -85.0511, 180.0, 85.0511), 2)) == 16


def test_depth_tiles_have_no_repeats() -> None:
    tiles = depth_tiles()
    assert len(tiles) == len(set(tiles))
    assert {z for z, _, _ in tiles} == set(range(9))


def test_mbtiles_counts_rows_from_the_south(tmp_path: Path) -> None:
    path = tmp_path / "a.mbtiles"
    write_mbtiles(path, {(2, 1, 0): b"north"})
    db = sqlite3.connect(path)
    assert db.execute("select tile_row, tile_data from tiles").fetchall() == [(3, b"north")]
    db.close()
