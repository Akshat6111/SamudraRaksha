"""Give each search team a rectangle, greedily, by probability found per hour.

The chance of seeing the boat inside a searched rectangle follows the random-search formula
1 - exp(-effort / area), where effort = speed x hours x sweep width. Team hours are hours on
scene: travel time to the area is not counted.
"""

from collections.abc import Sequence
from dataclasses import dataclass

import numpy as np

from sim.probability import Grid

AREA_FACTORS = (0.5, 1, 2, 4)  # rectangle area as a multiple of the team's effort
ASPECTS = (0.5, 1, 2)  # north-south length over east-west length


@dataclass(frozen=True)
class Team:
    """What one search unit can cover."""

    name: str
    speed_kmh: float
    hours: float
    sweep_width_km: float

    @property
    def effort_km2(self) -> float:
        return self.speed_kmh * self.hours * self.sweep_width_km


@dataclass(frozen=True)
class Assignment:
    """One team's rectangle and what it is expected to achieve."""

    team: str
    south: float
    west: float
    north: float
    east: float
    pod: float  # chance of seeing the boat if it is inside
    success: float  # chance this team finds it, after the teams planned before it

    @property
    def polygon(self) -> list[tuple[float, float]]:
        """Corners as (lat, lon), ready for ``search.apply_search``."""
        return [
            (self.south, self.west),
            (self.south, self.east),
            (self.north, self.east),
            (self.north, self.west),
        ]


@dataclass(frozen=True)
class Plan:
    """Assignments in the order they were chosen."""

    assignments: list[Assignment]
    success: float  # chance that any team finds the boat


def plan_search(grid: Grid, teams: Sequence[Team]) -> Plan:
    """Repeatedly take the team and rectangle with the most probability per hour."""
    if any(min(t.speed_kmh, t.hours, t.sweep_width_km) <= 0 for t in teams):
        raise ValueError("speed, hours and sweep width must be positive")
    remaining = grid.probability.copy()
    waiting = list(teams)
    chosen: list[Assignment] = []
    while waiting:
        options = [_best(remaining, team, grid.cell_km) for team in waiting]
        i = max(range(len(waiting)), key=lambda k: options[k][0] / waiting[k].hours)
        success, pod, rows, cols = options[i]
        remaining[rows, cols] *= 1 - pod
        chosen.append(_assignment(grid, waiting.pop(i).name, rows, cols, pod, success))
    return Plan(chosen, sum(a.success for a in chosen))


def _best(remaining: np.ndarray, team: Team, cell_km: float) -> tuple[float, float, slice, slice]:
    """The rectangle that gives this team the highest chance of success."""
    total = np.pad(remaining, ((1, 0), (1, 0))).cumsum(axis=0).cumsum(axis=1)
    best = (-1.0, 0.0, slice(0), slice(0))
    for factor in AREA_FACTORS:
        for aspect in ASPECTS:
            area = team.effort_km2 * factor
            height = int(np.clip(round(np.sqrt(area * aspect) / cell_km), 1, remaining.shape[0]))
            width = int(np.clip(round(np.sqrt(area / aspect) / cell_km), 1, remaining.shape[1]))
            inside = (
                total[height:, width:]
                - total[:-height, width:]
                - total[height:, :-width]
                + total[:-height, :-width]
            )
            row, col = np.unravel_index(np.argmax(inside), inside.shape)
            pod = float(1 - np.exp(-team.effort_km2 / (height * width * cell_km**2)))
            success = float(inside[row, col]) * pod
            if success > best[0]:
                rows, cols = slice(row, row + height), slice(col, col + width)
                best = (success, pod, rows, cols)
    return best


def _assignment(
    grid: Grid, team: str, rows: slice, cols: slice, pod: float, success: float
) -> Assignment:
    half_lat = (grid.lats[1] - grid.lats[0]) / 2
    half_lon = (grid.lons[1] - grid.lons[0]) / 2
    return Assignment(
        team=team,
        south=float(grid.lats[rows.start] - half_lat),
        west=float(grid.lons[cols.start] - half_lon),
        north=float(grid.lats[rows.stop - 1] + half_lat),
        east=float(grid.lons[cols.stop - 1] + half_lon),
        pod=pod,
        success=success,
    )
