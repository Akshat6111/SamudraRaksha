"""The ``Store`` in Postgres (Supabase).

The API connects as the database owner, so row-level security does not apply here: every caller
must have been checked by ``auth.require_role`` first.
"""

import uuid
from datetime import UTC, datetime

import numpy as np
from psycopg import Connection
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool
from sim.track import Fix

from service.store import (
    LOCK_TIMEOUT,
    MAX_ATTEMPTS,
    SIGHTING,
    SORTIE,
    Case,
    Check,
    Evidence,
    Job,
    Sighting,
    Sortie,
    merge,
)

JOB = "id::text, case_id::text, hours, status, attempts, locked_at, finished_order, error"
TABLES = {SORTIE: "public.search_sorties", SIGHTING: "public.sightings"}
# the team the reporter is on for this case, so team mates can read the report
TEAM = """(select a.team_id from public.assignments a
    join public.team_members m on m.team_id = a.team_id
    where a.case_id = %(case)s and m.user_id = %(user)s and a.status <> 'cancelled'
    order by a.created_at limit 1)"""


class PostgresStore:
    """Cases, jobs and search reports in the database, shared safely between processes."""

    def __init__(self, url: str, job_kind: str = "drift", max_connections: int = 4) -> None:
        self.job_kind = job_kind  # tests use their own, so a real worker never takes their jobs
        self.pool = ConnectionPool(
            url,
            min_size=1,
            max_size=max_connections,
            kwargs={"row_factory": dict_row},
            check=ConnectionPool.check_connection,
            open=True,
        )

    def close(self) -> None:
        self.pool.close()

    def role_of(self, user_id: str) -> str | None:
        if not _is_id(user_id):
            return None
        row = self._one("select role::text from public.profiles where id = %s", (user_id,))
        return row and row["role"]

    def get_case(self, case_id: str) -> Case | None:
        if not _is_id(case_id):
            return None
        with self.pool.connection() as conn:
            row = conn.execute(
                "select extensions.st_asgeojson(lkp, 12)::json as lkp, lkp_time, "
                "uncertainty_km, leeway_class, trip_id, replay, "
                "coalesce(round(extract(epoch from drift_start_latest - lkp_time) / 3600), 0)::int "
                "as start_window_h from public.cases where id = %s",
                (case_id,),
            ).fetchone()
            if row is None:
                return None
            # every fix up to the last known time, which is what the with-track AI needs
            fixes = conn.execute(
                "select at, extensions.st_y(geom) as lat, extensions.st_x(geom) as lon, "
                "drifting from public.trip_fixes where trip_id = %s and at <= %s order by at",
                (row["trip_id"], row["lkp_time"]),
            ).fetchall()
        return Case(
            id=case_id,
            lkp=_position(row["lkp"]),
            lkp_time=row["lkp_time"].astimezone(UTC),
            uncertainty_km=row["uncertainty_km"],
            boat_type=row["leeway_class"],
            track=tuple(Fix(_utc64(f["at"]), f["lat"], f["lon"], f["drifting"]) for f in fixes),
            start_window_h=row["start_window_h"],
            live=not row["replay"],
        )

    def enqueue(self, case_id: str, hours: int) -> Job:
        """A new job, or the case's job that is already waiting or running."""
        add = (
            "insert into public.jobs (kind, case_id, hours) values (%s, %s, %s) "
            "on conflict (case_id, kind) where status in ('queued', 'running') do nothing "
            f"returning {JOB}"
        )
        active = (
            f"select {JOB} from public.jobs where case_id = %s and kind = %s "
            "and status in ('queued', 'running')"
        )
        for _ in range(3):  # the active job can finish between the two statements
            row = self._one(add, (self.job_kind, case_id, hours)) or self._one(
                active, (case_id, self.job_kind)
            )
            if row:
                return Job(**row)
        raise RuntimeError("could not queue the job")

    def get_job(self, job_id: str) -> Job | None:
        if not _is_id(job_id):
            return None
        row = self._one(
            f"select {JOB} from public.jobs where id = %s and kind = %s", (job_id, self.job_kind)
        )
        return row and Job(**row)

    def claim(self, now: datetime | None = None) -> Job | None:
        """Take the oldest waiting job, or one whose worker has been silent too long.

        ``SKIP LOCKED`` makes two workers asking at once get different jobs.
        """
        now = now or datetime.now(UTC)
        args = {
            "kind": self.job_kind,
            "now": now,
            "stale": now - LOCK_TIMEOUT,
            "most": MAX_ATTEMPTS,
        }
        with self.pool.connection() as conn:
            conn.execute(
                "update public.jobs set status = 'failed', error = 'the run did not finish' "
                "where kind = %(kind)s and status = 'running' and locked_at < %(stale)s "
                "and attempts >= %(most)s",
                args,
            )
            row = conn.execute(
                "update public.jobs set status = 'running', attempts = attempts + 1, "
                "locked_at = %(now)s where id = ("
                "  select id from public.jobs where kind = %(kind)s and (status = 'queued' or "
                "  (status = 'running' and locked_at < %(stale)s and attempts < %(most)s)) "
                "  order by created_at, id limit 1 for update skip locked"
                f") returning {JOB}",
                args,
            ).fetchone()
        return row and Job(**row)

    def finish(self, job_id: str, attempt: int) -> None:
        """Mark a job done, unless another attempt has taken it over since."""
        self._run(
            "update public.jobs set status = 'done', "
            "finished_order = nextval('private.job_finish_order') "
            "where id = %s and status = 'running' and attempts = %s",
            (job_id, attempt),
        )

    def fail(self, job_id: str, attempt: int, error: str, retry: bool = False) -> None:
        """Record a failure; with ``retry`` the job waits again while attempts remain."""
        again = retry and attempt < MAX_ATTEMPTS
        self._run(
            "update public.jobs set status = %s, error = %s "
            "where id = %s and status = 'running' and attempts = %s",
            ("queued" if again else "failed", None if again else error, job_id, attempt),
        )

    def latest_done(self, case_id: str) -> Job | None:
        if not _is_id(case_id):
            return None
        row = self._one(
            f"select {JOB} from public.jobs where case_id = %s and kind = %s "
            "and status = 'done' order by finished_order desc limit 1",
            (case_id, self.job_kind),
        )
        return row and Job(**row)

    def queue_length(self) -> int:
        row = self._one(
            "select count(*) as n from public.jobs where kind = %s and status = 'queued'",
            (self.job_kind,),
        )
        return row["n"]

    def is_assigned(self, user_id: str, case_id: str) -> bool:
        if not (_is_id(user_id) and _is_id(case_id)):
            return False
        row = self._one(f"select {TEAM} is not null as yes", {"case": case_id, "user": user_id})
        return row["yes"]

    def evidence(self, case_id: str) -> Evidence:
        """The reports in force: everything saved for the case that was not withdrawn."""
        with self.pool.connection() as conn:
            known, withdrawn = _reports(conn, case_id)
        return known.without(withdrawn)

    def add_evidence(self, case_id: str, sent: Evidence, user_id: str, check: Check) -> set[str]:
        """Check and keep the new items in one transaction; a repeated report changes nothing."""
        with self.pool.connection() as conn:
            _lock_case(conn, case_id)  # so two requests cannot each pass the check on their own
            known, withdrawn = _reports(conn, case_id)
            new, gone = merge(known, withdrawn, sent, check)
            who = {"case": case_id, "user": user_id}
            for s in new.sorties:
                conn.execute(
                    "insert into public.search_sorties "
                    "(case_id, id, team_id, corners, pod, done_at, reported_by) values "
                    f"(%(case)s, %(id)s, {TEAM}, %(corners)s, %(pod)s, %(at)s, %(user)s)",
                    who | {"id": s.id, "corners": Jsonb(s.area), "pod": s.pod, "at": s.done_at},
                )
            for s in new.sightings:
                conn.execute(
                    "insert into public.sightings "
                    "(case_id, id, team_id, geom, seen_at, kind, reported_by) values "
                    f"(%(case)s, %(id)s, {TEAM}, "
                    "extensions.st_setsrid(extensions.st_makepoint(%(lon)s, %(lat)s), 4326), "
                    "%(at)s, %(kind)s, %(user)s)",
                    who | {"id": s.id, "lon": s.lon, "lat": s.lat, "at": s.seen_at, "kind": s.kind},
                )
        return gone

    def withdraw(self, case_id: str, kind: str, item_id: str, user_id: str, reason: str) -> bool:
        """Take a report out of the map, keeping the first reason; False if there is none."""
        table = TABLES[kind]
        with self.pool.connection() as conn:
            _lock_case(conn, case_id)
            conn.execute(
                f"update {table} set withdrawn_at = now(), withdrawn_by = %s, "
                "withdraw_reason = %s where case_id = %s and id = %s and withdrawn_at is null",
                (user_id, reason, case_id, item_id),
            )  # the database writes the audit log from this update
            found = conn.execute(
                f"select 1 from {table} where case_id = %s and id = %s", (case_id, item_id)
            ).fetchone()
        return found is not None

    def _one(self, query: str, args: object) -> dict | None:
        with self.pool.connection() as conn:
            return conn.execute(query, args).fetchone()

    def _run(self, query: str, args: object) -> None:
        with self.pool.connection() as conn:
            conn.execute(query, args)


def _lock_case(conn: Connection, case_id: str) -> None:
    conn.execute("select 1 from public.cases where id = %s for no key update", (case_id,))


def _reports(conn: Connection, case_id: str) -> tuple[Evidence, set[tuple[str, str]]]:
    """Every report ever saved for the case, and the (kind, id) keys of the withdrawn ones."""
    sorties = conn.execute(
        "select id, corners, pod, done_at, withdrawn_at from public.search_sorties "
        "where case_id = %s order by created_at, id",
        (case_id,),
    ).fetchall()
    sightings = conn.execute(
        "select id, extensions.st_y(geom) as lat, extensions.st_x(geom) as lon, seen_at, kind, "
        "withdrawn_at from public.sightings where case_id = %s order by created_at, id",
        (case_id,),
    ).fetchall()
    withdrawn = {(SORTIE, r["id"]) for r in sorties if r["withdrawn_at"]}
    withdrawn |= {(SIGHTING, r["id"]) for r in sightings if r["withdrawn_at"]}
    known = Evidence(
        tuple(
            Sortie(r["id"], tuple(tuple(p) for p in r["corners"]), r["pod"], r["done_at"])
            for r in sorties
        ),
        tuple(Sighting(r["id"], r["lat"], r["lon"], r["seen_at"], r["kind"]) for r in sightings),
    )
    return known, withdrawn


def _position(geojson: dict) -> tuple:
    """A point as (lat, lon), or a polygon as its (lat, lon) corners without the closing one."""
    if geojson["type"] == "Point":
        lon, lat = geojson["coordinates"]
        return (lat, lon)
    return tuple((lat, lon) for lon, lat in geojson["coordinates"][0][:-1])


def _utc64(when: datetime) -> np.datetime64:
    return np.datetime64(when.astimezone(UTC).replace(tzinfo=None), "ns")


def _is_id(value: str) -> bool:
    try:
        uuid.UUID(value)
    except ValueError:
        return False
    return True
