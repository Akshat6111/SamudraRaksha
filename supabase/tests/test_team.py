# ruff: noqa: F811  (pytest fixtures are imported, then named as arguments)
"""What a search team may add: sweep tracks and sighting photos. Every change is rolled back.

Run from the repo root:  api/.venv/Scripts/python -m pytest supabase/tests
"""

import json
import uuid
from types import SimpleNamespace

import psycopg
import pytest
from psycopg.errors import InsufficientPrivilege, InvalidParameterValue
from test_control import SEND, SQUARE, acting, late, team
from test_overdue import connection, db  # noqa: F401
from test_rls import POINT, one, signed_in

SWEEP = (
    "insert into public.sweeps (id, case_id, assignment_id, team_id, track, started_at, "
    "finished_at) values (%s, %s, %s, %s, '[[[85,15,0]]]', now(), now()) returning id"
)
UPLOAD = "insert into storage.objects (bucket_id, name) values ('sightings', %s) returning name"
ATTACH = "select public.attach_photo(%s, %s)"


def assigned(db: psycopg.Connection) -> SimpleNamespace:
    """A late boat with one zone each for two teams."""
    made = late(db)
    made.a, made.b = team(db), team(db)
    zones = [
        {"team_id": t.id, "corners": SQUARE, "pod": 0.6, "success": 0.3} for t in (made.a, made.b)
    ]
    zones[0] |= {"speed_kmh": 20, "hours": 4, "sweep_width_km": 1.5}
    acting(db, made.controller, SEND, made.case, json.dumps(zones))
    for t in (made.a, made.b):
        t.zone = one(
            db,
            "select id::text from public.assignments where case_id = %s and team_id = %s",
            made.case,
            t.id,
        )
    return made


def sighting(db: psycopg.Connection, made: SimpleNamespace, by: SimpleNamespace) -> str:
    key = str(uuid.uuid4())
    db.execute(
        "insert into public.sightings (case_id, id, team_id, geom, seen_at, kind, reported_by) "
        f"values (%s, %s, %s, {POINT}, now(), 'boat', %s)",
        (made.case, key, by.id, by.searcher),
    )
    return key


def visible(db: psycopg.Connection, who: str, query: str, *args: object) -> int:
    with signed_in(db, who):
        return len(db.execute(query, args).fetchall())


def test_a_sent_zone_keeps_the_teams_effort_when_given(db: psycopg.Connection) -> None:
    made = assigned(db)
    query = "select speed_kmh, hours, sweep_width_km from public.assignments where id = %s"
    assert db.execute(query, (made.a.zone,)).fetchone() == (20, 4, 1.5)
    assert db.execute(query, (made.b.zone,)).fetchone() == (None, None, None)


def test_a_team_adds_and_reads_only_its_own_track(db: psycopg.Connection) -> None:
    made = assigned(db)
    key = str(uuid.uuid4())
    acting(db, made.a.searcher, SWEEP, key, made.case, made.a.zone, made.a.id)
    read = "select 1 from public.sweeps where id = %s"
    for who, count in ((made.a.searcher, 1), (made.controller, 1), (made.b.searcher, 0)):
        assert visible(db, who, read, key) == count
    for who in (made.family, made.fisher, made.officer):
        assert visible(db, who, read, key) == 0


@pytest.mark.parametrize(("zone_of", "team_of"), [("a", "a"), ("b", "a"), ("a", "b")])
def test_a_track_cannot_be_added_for_another_team(
    db: psycopg.Connection, zone_of: str, team_of: str
) -> None:
    made = assigned(db)
    teams = {"a": made.a, "b": made.b}
    with pytest.raises(InsufficientPrivilege):
        acting(
            db,
            made.b.searcher,
            SWEEP,
            str(uuid.uuid4()),
            made.case,
            teams[zone_of].zone,
            teams[team_of].id,
        )


def test_the_photo_bucket_is_private(db: psycopg.Connection) -> None:
    assert one(db, "select public from storage.buckets where id = 'sightings'") is False


def test_only_the_reporter_adds_a_photo_and_their_team_and_control_read_it(
    db: psycopg.Connection,
) -> None:
    made = assigned(db)
    key = sighting(db, made, made.a)
    path = f"{made.case}/{key}.jpg"
    for who in (made.b.searcher, made.family, made.controller):
        with pytest.raises(InsufficientPrivilege):
            acting(db, who, UPLOAD, path)
    acting(db, made.a.searcher, UPLOAD, path)
    read = "select 1 from storage.objects where bucket_id = 'sightings' and name = %s"
    for who, count in ((made.a.searcher, 1), (made.controller, 1), (made.b.searcher, 0)):
        assert visible(db, who, read, path) == count
    assert visible(db, made.family, read, path) == 0


def test_a_photo_is_linked_once_it_is_uploaded(db: psycopg.Connection) -> None:
    made = assigned(db)
    key = sighting(db, made, made.a)
    with pytest.raises(InvalidParameterValue):
        acting(db, made.a.searcher, ATTACH, made.case, key)
    acting(db, made.a.searcher, UPLOAD, f"{made.case}/{key}.jpg")
    with pytest.raises(InsufficientPrivilege):
        acting(db, made.b.searcher, ATTACH, made.case, key)
    acting(db, made.a.searcher, ATTACH, made.case, key)
    acting(db, made.a.searcher, ATTACH, made.case, key)  # again changes nothing
    linked = one(db, "select photo_path from public.sightings where id = %s", key)
    assert linked == f"{made.case}/{key}.jpg"
