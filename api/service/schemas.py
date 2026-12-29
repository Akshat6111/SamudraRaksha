"""What the endpoints accept and return. Limits keep one request from exhausting the server."""

from typing import Annotated, Literal

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)
from sim.engine import MAX_H

Id = Annotated[str, Field(min_length=1, max_length=64)]
Latitude = Annotated[float, Field(ge=-90, le=90)]
Longitude = Annotated[float, Field(ge=-180, le=180)]
Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class Request(BaseModel):
    """Unknown fields and NaN are refused."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class DriftRequest(Request):
    case_id: Id
    hours: int | None = Field(None, ge=1, le=MAX_H)  # default: 72, or up to now if longer


class TeamIn(Request):
    name: Id
    speed_kmh: float = Field(gt=0, le=200)
    hours: float = Field(gt=0, le=48)
    sweep_width_km: float = Field(gt=0, le=50)


class PlanRequest(Request):
    case_id: Id
    at: AwareDatetime
    teams: list[TeamIn] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def names_differ(self) -> "PlanRequest":
        if len({t.name for t in self.teams}) != len(self.teams):
            raise ValueError("team names must be different")
        return self


class SortieIn(Request):
    id: Id  # made by the client, so a retried request is not counted twice
    area: list[tuple[Latitude, Longitude]] = Field(min_length=3, max_length=100)
    pod: float = Field(ge=0, le=1)
    done_at: AwareDatetime


class SightingIn(Request):
    id: Id
    lat: Latitude
    lon: Longitude
    seen_at: AwareDatetime
    kind: Literal["debris", "boat", "other"]


class UpdateRequest(Request):
    case_id: Id
    sorties: list[SortieIn] = Field(default_factory=list, max_length=50)
    sightings: list[SightingIn] = Field(default_factory=list, max_length=50)
    hour: int | None = Field(None, ge=0, le=MAX_H)  # which hour's map to return; default last
    map: bool = True  # False for a screen that reads the new areas itself

    @model_validator(mode="after")
    def something_to_add(self) -> "UpdateRequest":
        if not self.sorties and not self.sightings:
            raise ValueError("send at least one sortie or sighting")
        return self


class WithdrawRequest(Request):
    case_id: Id
    kind: Literal["sortie", "sighting"]
    id: Id
    reason: Reason  # kept in the audit log
    hour: int | None = Field(None, ge=0, le=MAX_H)  # which hour's map to return; default last
