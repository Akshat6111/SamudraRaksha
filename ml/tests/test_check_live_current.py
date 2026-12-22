"""Tests for reading Open-Meteo currents, from a made-up cached response."""

import json
from pathlib import Path

import check_live_current
import pytest


def test_open_meteo_direction_and_unit(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    hours = 24 * check_live_current.DAYS
    hourly = {
        "ocean_current_velocity": [3.6] * hours,  # 1 m/s
        "ocean_current_direction": [90] * hours,  # flowing toward the east
    }
    body = [{"hourly": hourly, "hourly_units": {"ocean_current_velocity": "km/h"}}]
    (tmp_path / "om_current_2026-01-05.json").write_text(json.dumps(body))
    monkeypatch.setattr(check_live_current, "CHECKS", tmp_path)
    got = check_live_current.open_meteo("2026-01-05", [(13.0, 81.0)])
    assert got.shape == (check_live_current.DAYS, 1, 2)
    assert got[0, 0] == pytest.approx([1.0, 0.0])
