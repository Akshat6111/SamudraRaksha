"""Run the whole API flow against a real uvicorn server, and report time and peak memory.

Run from the repo root:  python api/smoke.py
The case, the currents, the wind and the login key are all made up, so this tests the plumbing
and the cost, not accuracy. The server is its own process, so its memory is measured alone.
Numbers are for this computer.
"""

import argparse
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import jwt
import numpy as np
import uvicorn
from benchmark import HOUR, LIMIT_MB, LIMIT_S, START, T0, field, peak_memory_mb
from main import create_app
from service.auth import Verifier
from service.settings import Settings
from service.store import Case, MemoryStore
from sim.forcing import Forcing
from sim.track import Fix

URL = "http://smoke.invalid"
HOURS = 72
TEAMS = [
    {"name": "coast guard ship", "speed_kmh": 25, "hours": 8, "sweep_width_km": 2},
    {"name": "fishing boat", "speed_kmh": 12, "hours": 6, "sweep_width_km": 0.5},
]


def serve(folder: Path, port: int, secret: str) -> None:
    """The server process: two seeded cases, one with a track so the AI runs too."""
    t0 = T0.astype("datetime64[s]").item().replace(tzinfo=UTC)
    track = tuple(Fix(T0 - h * HOUR, 15.0, 85.0 - 0.005 * h, True) for h in range(25))
    store = MemoryStore(roles={"smoke": "controller"})
    store.add_cases([Case("physics", (15.0, 85.0), t0), Case("ai", (15.0, 85.0), t0, track=track)])
    settings = Settings(forcing_path=folder / "forcing.npz", results_dir=folder / "results")
    app = create_app(settings, store=store, verifier=Verifier(URL, secret))
    app.add_api_route("/smoke/memory", peak_memory_mb)  # only in this script
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning")


def flow(api: httpx.Client, case: str) -> float:
    """Drift, map, plan, "searched, nothing found", new map; returns the drift job's seconds."""
    began = time.perf_counter()
    job = _ok(api.post("/drift", json={"case_id": case, "hours": HOURS}))["job_id"]
    while (got := _ok(api.get(f"/drift/{job}")))["status"] in ("queued", "running"):
        time.sleep(0.05)
    seconds = time.perf_counter() - began
    if got["status"] != "done" or got["mode"] != case:
        raise RuntimeError(f"{case} run: {got.get('error') or got.get('reason')}")
    reply = api.get(f"/drift/{job}")
    print(
        f"  {case:7}  job done in {seconds:.2f} s; 50% area {got['area50_km2']:,.0f} km2, "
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
    return seconds


def main() -> None:
    """Make the data, start the server, run both modes and compare with the targets."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serve", nargs=3, metavar=("FOLDER", "PORT", "SECRET"))
    args = parser.parse_args()
    if args.serve:
        folder, port, secret = args.serve
        serve(Path(folder), int(port), secret)
        return
    with tempfile.TemporaryDirectory() as folder:
        daily = START + np.arange(10) * 24 * HOUR
        hourly = START + np.arange(217) * HOUR
        forcing = Forcing(field(daily, 1 / 12, 0.3, 24), field(hourly, 0.5, 6.0, 1))
        forcing.save(Path(folder) / "forcing.npz")
        secret = secrets.token_urlsafe(48)  # thrown away with the server
        port = _free_port()
        server = subprocess.Popen([sys.executable, __file__, "--serve", folder, str(port), secret])
        try:
            seconds, memory = _drive(port, secret, server)
        finally:
            server.terminate()
            server.wait(timeout=30)
    fast, small = seconds < LIMIT_S, memory < LIMIT_MB
    print(f"  server peak memory {memory:.0f} MB")
    print(f"  slowest job under {LIMIT_S:.0f} s: {fast}, under {LIMIT_MB:.0f} MB: {small}")
    if not (fast and small):
        raise SystemExit(1)


def _drive(port: int, secret: str, server: subprocess.Popen) -> tuple[float, float]:
    """The client side: the slowest job's seconds and the server's peak memory."""
    claims = {"sub": "smoke", "aud": "authenticated", "iss": f"{URL}/auth/v1"}
    claims["exp"] = datetime.now(UTC) + timedelta(minutes=10)
    headers = {"Authorization": f"Bearer {jwt.encode(claims, secret, 'HS256')}"}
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
        slowest = max(flow(api, case) for case in ("physics", "ai"))
        return slowest, _ok(api.get("/smoke/memory"))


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
