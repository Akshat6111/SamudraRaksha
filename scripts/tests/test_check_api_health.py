"""Tests for what counts as an unhealthy drift API."""

from datetime import UTC, datetime

from check_api_health import problems

NOW = datetime(2027, 1, 2, 12, tzinfo=UTC)


def reply(made_at: str | None = "2027-01-02T02:40:00Z", alive: bool = True) -> dict:
    forcing = {"made_at": made_at} if made_at else {"current": []}
    return {"status": "ok", "worker_alive": alive, "forcing": forcing}


def test_a_working_api_has_no_problems() -> None:
    assert problems(reply(), NOW) == []


def test_each_fault_is_named() -> None:
    assert "worker" in problems(reply(alive=False), NOW)[0]
    assert "from 2026-12-31" in problems(reply("2026-12-31T02:40:00Z"), NOW)[0]
    assert "when it was made" in problems(reply(None), NOW)[0]
    assert "no current and wind" in problems(reply() | {"forcing": None}, NOW)[0]
