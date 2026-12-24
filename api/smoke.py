"""Run the whole API flow against a real uvicorn server, and report time and peak memory.

Run from the repo root:  python api/smoke.py [--supabase]
The case, the currents, the wind and the login key are all made up, so this tests the plumbing
and the cost, not accuracy. The server is its own process, so its memory is measured alone.
Numbers are for this computer.

With ``--supabase`` the cases, jobs and reports go to the database in ``.env`` and the drift
results to Storage; the server is also restarted with an empty disk. Everything made is removed.
Needs requirements-dev.txt.
"""

import argparse
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import jwt
import numpy as np
import uvicorn
from benchmark import HOUR, LIMIT_MB, LIMIT_S, START, T0, field, peak_memory_mb
from main import create_app
from service.auth import Verifier
from service.bucket import SupabaseBucket
from service.postgres_store import PostgresStore
from service.settings import Settings
from service.store import Case, MemoryStore
from sim.forcing import Forcing
from sim.track import Fix

sys.path.append(str(Path(__file__).parent / "tests"))  # for the database helpers

URL = "http://smoke.invalid"
HOURS = 72
TEAMS = [
    {"name": "coast guard ship", "speed_kmh": 25, "hours": 8, "sweep_width_km": 2},
    {"name": "fishing boat", "speed_kmh": 12, "hours": 6, "sweep_width_km": 0.5},
]


def serve(folder: Path, port: int, secret: str, kind: str) -> None:
    """The server process. ``kind`` is empty for the in-memory store, else the test job kind."""
    forcing = folder.parent / "forcing.npz"
    if kind:
        from database import setting  # tests/database.py

        settings = Settings(
            supabase_url=setting("SUPABASE_URL").rstrip("/"),
            secret_key=setting("SUPABASE_SECRET_KEY"),
            database_url=setting("DATABASE_URL"),
            forcing_path=forcing,
            results_dir=folder,
        )
        store = PostgresStore(settings.database_url, job_kind=kind)
    else:
        settings = Settings(forcing_path=forcing, results_dir=folder)
        t0 = T0.astype("datetime64[s]").item().replace(tzinfo=UTC)
        track = tuple(Fix(T0 - h * HOUR, *_drifted(h), True) for h in range(25))
        store = MemoryStore(roles={"smoke": "controller"})
        store.add_cases(
            [Case("physics", (15.0, 85.0), t0), Case("ai", (15.0, 85.0), t0, track=track)]
        )
    app = create_app(settings, store=store, verifier=Verifier(URL, secret))
    app.add_api_route("/smoke/memory", peak_memory_mb)  # only in this script
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")


def _drifted(hours_ago: int) -> tuple[float, float]:
    return 15.0, 85.0 - 0.005 * hours_ago


def flow(api: httpx.Client, case: str, mode: str, poll_s: float = 0.05) -> tuple[float, str, dict]:
    """Drift, map, plan, "searched, nothing found", withdraw; returns seconds, job and map."""
    began = time.perf_counter()
    job = _ok(api.post("/drift", json={"case_id": case, "hours": HOURS}))["job_id"]
    while (got := _ok(api.get(f"/drift/{job}")))["status"] in ("queued", "running"):
        time.sleep(poll_s)
    seconds = time.perf_counter() - began
    if got["status"] != "done" or got["mode"] != mode:
        raise RuntimeError(f"{mode} run: {got.get('error') or got.get('reason')}")
    reply = api.get(f"/drift/{job}")
    print(
        f"  {mode:7}  job done in {seconds:.2f} s; 50% area {got['area50_km2']:,.0f} km2, "
        f"90% {got['area90_km2']:,.0f} km2; map {len(reply.content) / 1e6:.1f} MB "
        f"({int(reply.headers.get('content-length', 0)) / 1e3:.0f} kB sent)"
    )
    at = got["at"]
    plan = _ok(api.post("/search/plan", json={"case_id": case, "at": at, "teams": TEAMS}))
    sorties = [
        {"id": f"{case}-{i}", "area": a["area"], "pod": a["pod"], "done_at": at}
        for i, a in enumerate(plan["assignments"])
    ]
    after = _ok(api.post("/search/update", json={"case_id": case, "sorties": sorties}))
    if after["cells"] == got["cells"]:
        raise RuntimeError("the search did not change the map")
    before = sum(a["success"] for a in plan["assignments"])
    print(
        f"           plan: {before:.0%} expected success; after nothing found, "
        f"90% area {after['area90_km2']:,.0f} km2"
    )
    for sortie in sorties:
        body = {"case_id": case, "kind": "sortie", "id": sortie["id"], "reason": "smoke test"}
        undone = _ok(api.post("/search/withdraw", json=body))
    if undone["cells"] != got["cells"]:
        raise RuntimeError("withdrawing every search did not give the first map back")
    print("           withdrawn: the first map is back")
    return seconds, job, got


def main() -> None:
    """Make the data, start the server, run both modes and compare with the targets."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--supabase", action="store_true", help="use the database in .env")
    parser.add_argument("--serve", nargs=4, metavar=("FOLDER", "PORT", "SECRET", "KIND"))
    args = parser.parse_args()
    if args.serve:
        folder, port, secret, kind = args.serve
        serve(Path(folder), int(port), secret, kind)
        return
    with tempfile.TemporaryDirectory() as folder:
        daily = START + np.arange(10) * 24 * HOUR
        hourly = START + np.arange(217) * HOUR
        forcing = Forcing(field(daily, 1 / 12, 0.3, 24), field(hourly, 0.5, 6.0, 1))
        forcing.save(Path(folder) / "forcing.npz")
        if args.supabase:
            seconds, memory = _on_supabase(Path(folder))
        else:
            with _server(Path(folder) / "results", "smoke", "") as api:
                seconds = max(flow(api, mode, mode)[0] for mode in ("physics", "ai"))
                memory = _ok(api.get("/smoke/memory"))
    fast, small = seconds < LIMIT_S, memory < LIMIT_MB
    print(f"  server peak memory {memory:.0f} MB")
    print(f"  slowest job under {LIMIT_S:.0f} s: {fast}, under {LIMIT_MB:.0f} MB: {small}")
    if not (fast and small):
        raise SystemExit(1)


def _on_supabase(folder: Path) -> tuple[float, float]:
    """The same flow against the real database and Storage, then again after a restart."""
    from database import Scratch, setting  # tests/database.py

    scratch = Scratch()
    bucket = SupabaseBucket(setting("SUPABASE_URL").rstrip("/"), setting("SUPABASE_SECRET_KEY"))
    try:
        user = scratch.user("controller")
        cases = {"physics": scratch.case(15.0, 85.0, _t0()), "ai": _case_with_track(scratch)}
        with _server(folder / "first", user, scratch.kind) as api:
            done = {mode: flow(api, case, mode) for mode, case in cases.items()}
            memory = _ok(api.get("/smoke/memory"))
        with _server(folder / "second", user, scratch.kind) as api:  # an empty disk
            for mode, (_, job, got) in done.items():
                if _ok(api.get(f"/drift/{job}"))["cells"] != got["cells"]:
                    raise RuntimeError(f"{mode}: the map changed after a restart")
        print("  after a restart with an empty disk, both maps came back from Storage")
        sizes = [f.stat().st_size / 1e6 for f in (folder / "first").glob("*.npz")]
        print("  saved runs: " + ", ".join(f"{size:.1f} MB" for size in sorted(sizes)))
        return max(seconds for seconds, _, _ in done.values()), memory
    finally:
        for (job,) in scratch.sql("select id::text from public.jobs where kind = %s", scratch.kind):
            bucket.delete(f"{job}.npz")
        scratch.close()
        print("  test rows and files removed")


def _t0() -> datetime:
    return T0.astype("datetime64[s]").item().replace(tzinfo=UTC)


def _case_with_track(scratch: "Scratch", when: datetime | None = None) -> str:  # noqa: F821
    """A case whose trip has 24 h of drifting fixes up to ``when``, so the AI runs."""
    when = when or _t0()
    owner = scratch.user("fisher")
    ((boat,),) = scratch.sql(
        "insert into public.boats (owner_id, reg_no) values (%s, %s) returning id::text",
        owner,
        f"TEST-{scratch.kind}",
    )
    scratch.boats.append(boat)
    ((trip,),) = scratch.sql(
        "insert into public.trips (boat_id, harbour_id, crew_count, depart_at, "
        "expected_return_at, status) select %s, id, 4, %s, %s, 'returned' "
        "from public.harbours limit 1 returning id::text",
        boat,
        when - timedelta(days=2),
        when,
    )
    for h in range(25):
        lat, lon = _drifted(h)
        scratch.sql(
            "insert into public.trip_fixes (trip_id, at, geom, drifting) values "
            "(%s, %s, extensions.st_setsrid(extensions.st_makepoint(%s, %s), 4326), true)",
            trip,
            when - timedelta(hours=h),
            lon,
            lat,
        )
    case = scratch.case(15.0, 85.0, when)
    scratch.sql("update public.cases set trip_id = %s where id = %s", trip, case)
    return case


@contextmanager
def _server(folder: Path, user: str, kind: str) -> Iterator[httpx.Client]:
    """Start the server process and give a signed-in client for it."""
    secret = secrets.token_urlsafe(48)  # thrown away with the server
    port = _free_port()
    command = [sys.executable, __file__, "--serve", str(folder), str(port), secret, kind]
    server = subprocess.Popen(command)
    claims = {"sub": user, "aud": "authenticated", "iss": f"{URL}/auth/v1"}
    claims["exp"] = datetime.now(UTC) + timedelta(minutes=10)
    headers = {"Authorization": f"Bearer {jwt.encode(claims, secret, 'HS256')}"}
    try:
        with httpx.Client(base_url=f"http://127.0.0.1:{port}", headers=headers, timeout=60) as api:
            for _ in range(300):
                if server.poll() is not None:
                    raise RuntimeError("the server stopped while starting")
                try:
                    health = api.get("/health").json()
                    break
                except httpx.TransportError:
                    time.sleep(0.1)
            else:
                raise RuntimeError("the server did not start within 30 s")
            print(f"server up, forcing {health['forcing']['current']}; {HOURS} h, 5,000 particles")
            yield api
    finally:
        server.terminate()
        server.wait(timeout=30)


def _free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def _ok(response: httpx.Response) -> object:
    if response.is_error:
        raise RuntimeError(f"{response.status_code} {response.text}")
    return response.json()


if __name__ == "__main__":
    main()
