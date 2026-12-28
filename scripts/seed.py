"""Add the harbours, 20 made-up boats, two search teams and a demo login for every role.

Safe to run again: rows are matched by name, registration number or email, and the demo
password is reset to DEMO_PASSWORD. Run from the repo root:
    api/.venv/Scripts/python scripts/seed.py
"""

import csv

import httpx
import psycopg
from local_env import ROOT, require

HARBOURS = ROOT / "supabase" / "seed" / "harbours.csv"
# login name -> (role, display name, harbour of an officer)
USERS = {
    "controller": ("controller", "Demo Controller", None),
    "officer": ("harbour_officer", "Demo Harbour Officer", "Visakhapatnam"),
    "fisher1": ("fisher", "Demo Fisher 1", None),
    "fisher2": ("fisher", "Demo Fisher 2", None),
    "family1": ("family", "Demo Family 1", None),
    "family2": ("family", "Demo Family 2", None),
    "searcher1": ("searcher", "Demo Searcher 1", None),
    "searcher2": ("searcher", "Demo Searcher 2", None),
    "public": ("public", "Demo Visitor", None),
    "admin": ("admin", "Demo Admin", None),
}
# Made-up numbers for sign-in by code. They work only as Supabase "test phone numbers", whose
# codes are typed into the dashboard; no SMS is ever sent.
PHONES = {"fisher1": "910000000007", "family1": "910000000021", "searcher1": "910000000031"}
TEAMS = {"Demo Search Team A": "searcher1", "Demo Search Team B": "searcher2"}
BOATS = 20


def email(name: str) -> str:
    return f"demo-{name}@example.com"  # example.com is reserved, so no real person has it


def main() -> None:
    """Create or update everything, then print what is there."""
    url, secret, database, password = require(
        "SUPABASE_URL", "SUPABASE_SECRET_KEY", "DATABASE_URL", "DEMO_PASSWORD"
    )
    if len(password) < 12:
        raise SystemExit("DEMO_PASSWORD needs 12 or more characters")
    with psycopg.connect(database) as conn:
        harbours = _harbours(conn)
    users = _logins(url.rstrip("/"), secret, database, password)
    with psycopg.connect(database) as conn:
        for name, (role, display, harbour) in USERS.items():
            conn.execute(
                "update public.profiles set role = %s, name = %s, harbour_id = %s where id = %s",
                (role, display, harbours.get(harbour), users[name]),
            )
        _boats(conn, users, list(harbours.values()))
        _teams(conn, users)
        for table in ("harbours", "boats", "boat_family", "teams", "profiles"):
            count = conn.execute(f"select count(*) from public.{table}").fetchone()[0]
            print(f"{table}: {count}")
    print("demo logins: " + ", ".join(email(name) for name in USERS))


def _harbours(conn: psycopg.Connection) -> dict[str, str]:
    with HARBOURS.open(encoding="utf-8") as file:
        for row in csv.DictReader(file):
            conn.execute(
                "insert into public.harbours (name, state, geom, source_url) values "
                "(%s, %s, extensions.st_setsrid(extensions.st_makepoint(%s, %s), 4326), %s) "
                "on conflict (name) do update set state = excluded.state, "
                "geom = excluded.geom, source_url = excluded.source_url",
                (row["name"], row["state"], row["lon"], row["lat"], row["source_url"]),
            )
    return dict(conn.execute("select name, id from public.harbours").fetchall())


def _logins(url: str, secret: str, database: str, password: str) -> dict[str, str]:
    """Make each login through Supabase Auth's admin API, or reset its password."""
    with psycopg.connect(database) as conn:
        known = dict(conn.execute("select email, id::text from auth.users").fetchall())
    users = {}
    with httpx.Client(base_url=f"{url}/auth/v1", headers={"apikey": secret}, timeout=30) as api:
        for name, (_, display, _) in USERS.items():
            body = {"password": password, "email_confirm": True}
            if name in PHONES:
                body |= {"phone": PHONES[name], "phone_confirm": True}
            if email(name) in known:
                reply = api.put(f"/admin/users/{known[email(name)]}", json=body)
            else:
                body |= {"email": email(name), "user_metadata": {"name": display}}
                reply = api.post("/admin/users", json=body)
            if reply.is_error:
                raise SystemExit(f"{email(name)}: HTTP {reply.status_code} {reply.text[:200]}")
            users[name] = reply.json()["id"]
    return users


def _boats(conn: psycopg.Connection, users: dict[str, str], harbours: list[str]) -> None:
    for i in range(BOATS):
        skiff = i % 5 == 4
        conn.execute(
            "insert into public.boats "
            "(owner_id, harbour_id, reg_no, name, type, length_m, leeway_class) "
            "values (%s, %s, %s, %s, %s, %s, %s) on conflict (reg_no) do nothing",
            (
                users["fisher1" if i % 2 == 0 else "fisher2"],
                harbours[i % len(harbours)],
                f"DEMO-{i + 1:03d}",
                f"Demo Boat {i + 1}",
                "skiff" if skiff else "fishing boat",
                6 + i % 3 if skiff else 9 + i % 8,
                "SKIFF-1" if skiff else "FISHING-VESSEL-1",
            ),
        )
    for user, reg_no in (("family1", "DEMO-001"), ("family2", "DEMO-002")):
        conn.execute(
            "insert into public.boat_family (boat_id, user_id) "
            "select id, %s from public.boats where reg_no = %s on conflict do nothing",
            (users[user], reg_no),
        )


def _teams(conn: psycopg.Connection, users: dict[str, str]) -> None:
    for team, member in TEAMS.items():
        conn.execute("insert into public.teams (name) values (%s) on conflict do nothing", (team,))
        conn.execute(
            "insert into public.team_members (team_id, user_id) "
            "select id, %s from public.teams where name = %s on conflict do nothing",
            (users[member], team),
        )


if __name__ == "__main__":
    main()
