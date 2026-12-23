"""Throwaway users and cases in the real database, for tests; everything made is removed again.

The connection string comes from the environment or the repo's ``.env``. It is read without
putting it into ``os.environ``, so importing ``main`` in other tests never touches the database.
"""

import os
import uuid
from datetime import UTC, datetime
from pathlib import Path

import psycopg
import pytest
from dotenv import dotenv_values
from service.postgres_store import PostgresStore

ENV_FILE = Path(__file__).resolve().parents[2] / ".env"
T0 = datetime(2020, 1, 1, tzinfo=UTC)


def setting(name: str) -> str:
    return os.environ.get(name) or dotenv_values(ENV_FILE).get(name) or ""


class Scratch:
    """A store with its own job kind, so no running worker ever takes a test's jobs."""

    def __init__(self) -> None:
        self.url = setting("DATABASE_URL")
        if not self.url:
            pytest.skip("DATABASE_URL is not set: the database was NOT tested")
        self.kind = f"test-{uuid.uuid4().hex[:8]}"
        self.store = PostgresStore(self.url, job_kind=self.kind)
        self.cases: list[str] = []
        self.users: list[str] = []
        self.teams: list[str] = []
        self.boats: list[str] = []

    def sql(self, query: str, *args: object) -> list[tuple]:
        with psycopg.connect(self.url) as conn:
            got = conn.execute(query, args)
            return got.fetchall() if got.description else []

    def user(self, role: str) -> str:
        key = str(uuid.uuid4())
        self.users.append(key)
        self.sql(
            "insert into auth.users (id, email) values (%s, %s)", key, f"test-{key}@example.com"
        )
        self.sql("update public.profiles set role = %s where id = %s", role, key)
        return key

    def case(self, lat: float = 10.0, lon: float = 85.0, when: datetime = T0) -> str:
        key = str(uuid.uuid4())
        self.cases.append(key)
        self.sql(
            "insert into public.cases (id, replay, lkp, lkp_time) values "
            "(%s, true, extensions.st_setsrid(extensions.st_makepoint(%s, %s), 4326), %s)",
            key,
            lon,
            lat,
            when,
        )
        return key

    def assign(self, user_id: str, case_id: str) -> str:
        team = str(uuid.uuid4())
        self.teams.append(team)
        self.sql("insert into public.teams (id, name) values (%s, %s)", team, f"test {team}")
        self.sql(
            "insert into public.team_members (team_id, user_id) values (%s, %s)", team, user_id
        )
        self.sql("insert into public.assignments (case_id, team_id) values (%s, %s)", case_id, team)
        return team

    def close(self) -> None:
        self.store.close()
        with psycopg.connect(self.url) as conn:  # one transaction
            trips = conn.execute(
                "select id from public.trips where boat_id = any(%s::uuid[])", (self.boats,)
            ).fetchall()
            conn.execute("delete from public.cases where id = any(%s::uuid[])", (self.cases,))
            conn.execute("delete from public.teams where id = any(%s::uuid[])", (self.teams,))
            conn.execute(
                "delete from public.trips where id = any(%s::uuid[])", ([t[0] for t in trips],)
            )
            conn.execute("delete from public.boats where id = any(%s::uuid[])", (self.boats,))
            # only the database owner can do this, and only test rows are removed
            conn.execute("alter table public.audit_log disable trigger audit_log_append_only")
            conn.execute(
                "delete from public.audit_log where case_id = any(%s::uuid[])", (self.cases,)
            )
            conn.execute("alter table public.audit_log enable trigger audit_log_append_only")
            conn.execute("delete from auth.users where id = any(%s::uuid[])", (self.users,))
