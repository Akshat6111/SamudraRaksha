"""Tests for writing the baseline section."""

from pathlib import Path

from baseline_report import END, START, cell, write_section


def test_cell_shows_value_and_interval() -> None:
    assert cell([1234.4, 1000, 2000]) == "1,234 (1,000 to 2,000)"


def test_section_is_added_once_and_then_replaced(tmp_path: Path) -> None:
    path = tmp_path / "doc.md"
    path.write_text("# Title\n", encoding="utf-8")
    for body in ("first", "second"):
        write_section(path, f"{START}\n{body}\n{END}")
    text = path.read_text(encoding="utf-8")
    assert text.startswith("# Title\n")
    assert "second" in text and "first" not in text
    assert text.count(START) == 1
