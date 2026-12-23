"""The two checks the roadmap asks for, from outside: real logins against Supabase's own API.

Needs the seeded demo accounts (scripts/seed.py). The trips and cases it adds are removed.
"""

import uuid
from collections.abc import Iterator
from types import SimpleNamespace

import httpx
import psycopg
import pytest
from local_env import require
from service.auth import Verifier

POINT = "extensions.st_setsrid(extensions.st_makepoint(85, 15), 4326)"


@pytest.fixture(scope="module")
def project() -> SimpleNamespace:
    try:
        url, key, database, password = require(
            "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "DATABASE_URL", "DEMO_PASSWORD"
        )
    except SystemExit:
        pytest.skip("Supabase settings are not set: the Data API was NOT tested")
    return SimpleNamespace(url=url.rstrip("/"), key=key, database=database, password=password)


@pytest.fixture(scope="module")
def made(project: SimpleNamespace) -> Iterator[SimpleNamespace]:
    """A past trip and a case with one report for DEMO-001 and DEMO-002; team A gets the first."""
    got = SimpleNamespace(trips=[], cases=[])
    with psycopg.connect(project.database) as conn:
        for reg_no in ("DEMO-001", "DEMO-002"):
            trip = conn.execute(
                "insert into public.trips (boat_id, harbour_id, crew_count, depart_at, "
                "expected_return_at, status) select id, harbour_id, 4, now() - interval "
                "'2 days', now(), 'returned' from public.boats where reg_no = %s "
                "returning id::text",
                (reg_no,),
            ).fetchone()[0]
            case = conn.execute(
                "insert into public.cases (trip_id, lkp, lkp_time, status) "
                f"values (%s, {POINT}, now(), 'closed') returning id::text",
                (trip,),
            ).fetchone()[0]
            got.trips.append(trip)
            got.cases.append(case)
        team = conn.execute(
            "select id::text from public.teams where name = 'Demo Search Team A'"
        ).fetchone()[0]
        conn.execute(
            "insert into public.assignments (case_id, team_id) values (%s, %s)",
            (got.cases[0], team),
        )
        for case, owner_team in zip(got.cases, (team, None), strict=True):
            conn.execute(
                "insert into public.search_sorties (case_id, id, team_id, corners, pod, "
                "done_at, reported_by) select %s, %s, %s, '[[15,85],[15,86],[16,86]]', 0.5, "
                "now(), id from public.profiles where role = 'controller' limit 1",
                (case, str(uuid.uuid4()), owner_team),
            )
    try:
        yield got
    finally:
        with psycopg.connect(project.database) as conn:
            conn.execute("delete from public.cases where id = any(%s::uuid[])", (got.cases,))
            conn.execute("delete from public.trips where id = any(%s::uuid[])", (got.trips,))


def sign_in(project: SimpleNamespace, name: str) -> str:
    reply = httpx.post(
        f"{project.url}/auth/v1/token?grant_type=password",
        headers={"apikey": project.key},
        json={"email": f"demo-{name}@example.com", "password": project.password},
        timeout=30,
    )
    assert reply.status_code == 200, reply.text[:200]
    return reply.json()["access_token"]


def get(project: SimpleNamespace, token: str, path: str) -> list[dict]:
    reply = httpx.get(
        f"{project.url}/rest/v1/{path}",
        headers={"apikey": project.key, "Authorization": f"Bearer {token}"},
        timeout=30,
    )
    assert reply.status_code == 200, reply.text[:200]
    return reply.json()


def test_the_api_accepts_a_real_login_token(project: SimpleNamespace) -> None:
    assert uuid.UUID(Verifier(project.url).user_id(sign_in(project, "controller")))


def test_a_family_cannot_read_another_boats_trip(
    project: SimpleNamespace, made: SimpleNamespace
) -> None:
    token = sign_in(project, "family1")
    own, other = made.trips
    assert [t["id"] for t in get(project, token, f"trips?id=eq.{own}&select=id")] == [own]
    assert get(project, token, f"trips?id=eq.{other}&select=id") == []
    assert own in {t["id"] for t in get(project, token, "trips?select=id")}
    assert other not in {t["id"] for t in get(project, token, "trips?select=id")}


def test_a_searcher_sees_only_assigned_sorties(
    project: SimpleNamespace, made: SimpleNamespace
) -> None:
    token = sign_in(project, "searcher1")
    cases = {s["case_id"] for s in get(project, token, "search_sorties?select=case_id")}
    assert made.cases[0] in cases and made.cases[1] not in cases
