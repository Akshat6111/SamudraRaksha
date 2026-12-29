"""Checks on cutting and simplifying the coast."""

from build_coast import clip, simplify


def test_clip_cuts_a_square_to_the_box() -> None:
    square = [(-1.0, -1.0), (1.0, -1.0), (1.0, 1.0), (-1.0, 1.0)]
    got = clip(square, 0.0, 0.0, 5.0, 5.0)
    assert sorted(set(got)) == [(0.0, 0.0), (0.0, 1.0), (1.0, 0.0), (1.0, 1.0)]


def test_simplify_drops_points_on_a_straight_line_and_keeps_a_corner() -> None:
    line = [(0.0, 0.0), (1.0, 0.001), (2.0, 0.0), (2.0, 2.0)]
    assert simplify(line, 0.01) == [(0.0, 0.0), (2.0, 0.0), (2.0, 2.0)]
