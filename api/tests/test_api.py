"""Tests for the endpoints, from a queued job to an updated map."""

import time
from datetime import UTC, datetime, timedelta
from pathlib import Path

import jwt
import pytest
from fastapi.testclient import TestClient
from main import create_app
from service.auth import Verifier
from service.rate_limit import PER_DEMO_LOGIN, PER_PERSON, WINDOW_S, RateLimiter
from service.settings import Settings
from service.store import Case, MemoryStore
from sim.forcing import Forcing
from uniform_cubes import uniform

URL = "https://project.example"
SECRET = "a-test-secret-that-is-long-enough-for-hs256"
T0 = datetime(2020, 1, 1, tzinfo=UTC)
ROLES = {"ctl": "controller", "sea": "searcher", "fam": "family"}
EVERYWHERE = [[5, 75], [5, 95], [15, 95], [15, 75]]
TEAM = {"name": "boat 1", "speed_kmh": 20, "hours": 5, "sweep_width_km": 1}


def auth(user: str = "ctl", email: str = "") -> dict:
    claims = {"sub": user, "email": email, "aud": "authenticated", "iss": f"{URL}/auth/v1"}
    claims["exp"] = int(time.time()) + 600
    return {"Authorization": f"Bearer {jwt.encode(claims, SECRET, 'HS256')}"}


@pytest.fixture
def api(tmp_path: Path) -> TestClient:
    store = MemoryStore(roles=dict(ROLES), assigned={("sea", "c1")})
    store.add_cases([Case("c1", (10.0, 85.0), T0), Case("c2", (10.0, 85.0), T0)])
    app = create_app(
        Settings(results_dir=tmp_path, cors_origins=("https://web.example",)),
        store=store,
        verifier=Verifier(URL, SECRET),
        forcing=Forcing(uniform(0.3, 0.0), uniform(4.0, 0.0)),
        start_worker=False,
    )
    return TestClient(app)


def run(api: TestClient, hours: int = 24) -> str:
    got = api.post("/drift", json={"case_id": "c1", "hours": hours}, headers=auth())
    assert got.status_code == 202
    api.app.state.worker.run_once()
    return got.json()["job_id"]


def sortie(name: str = "s1", pod: float = 0.8, **changes: object) -> dict:
    half = [[5, 85.3], [5, 95], [15, 95], [15, 85.3]]
    done = (T0 + timedelta(hours=12)).isoformat()
    return {"id": name, "area": half, "pod": pod, "done_at": done} | changes


def update(api: TestClient, user: str = "ctl", **body: object) -> object:
    return api.post("/search/update", json={"case_id": "c1"} | body, headers=auth(user))


def test_a_job_goes_from_queued_to_a_map(api: TestClient) -> None:
    job = api.post("/drift", json={"case_id": "c1", "hours": 24}, headers=auth()).json()
    again = api.post("/drift", json={"case_id": "c1"}, headers=auth()).json()
    assert again["job_id"] == job["job_id"] and again["hours"] == 24
    assert api.get(f"/drift/{job['job_id']}", headers=auth()).json()["status"] == "queued"
    api.app.state.worker.run_once()
    got = api.get(f"/drift/{job['job_id']}", headers=auth()).json()
    assert (got["status"], got["hour"], got["mode"]) == ("done", 24, "physics")
    assert got["at"] == "2020-01-02T00:00:00Z"
    assert got["cells"]["features"] and got["outline90"]["geometry"]["coordinates"]
    assert 0 < got["area50_km2"] < got["area90_km2"]
    early = api.get(f"/drift/{job['job_id']}?hour=1", headers=auth()).json()
    assert early["area90_km2"] < got["area90_km2"]


def test_a_failed_job_says_why(api: TestClient) -> None:
    job = run(api, hours=240)
    got = api.get(f"/drift/{job}", headers=auth()).json()
    assert got["status"] == "failed" and "needs" in got["error"]


def test_plan_then_nothing_found_moves_the_probability(api: TestClient) -> None:
    job = run(api)
    at = (T0 + timedelta(hours=24)).isoformat()
    plan = api.post(
        "/search/plan", json={"case_id": "c1", "at": at, "teams": [TEAM]}, headers=auth()
    ).json()
    assert 0 < plan["success"] <= 1 and len(plan["assignments"][0]["area"]) == 4
    before = api.get(f"/drift/{job}", headers=auth()).json()
    found_nothing = sortie(area=plan["assignments"][0]["area"], done_at=at)
    after = update(api, sorties=[found_nothing]).json()
    assert after["cells"] != before["cells"]
    assert update(api, sorties=[found_nothing]).json()["cells"] == after["cells"]  # a retry
    assert api.get(f"/drift/{job}", headers=auth()).json()["cells"] == after["cells"]


def test_a_new_run_keeps_earlier_searches(api: TestClient) -> None:
    run(api)
    update(api, sorties=[sortie()])
    second = run(api, hours=48)
    assert len(api.app.state.store.evidence("c1").sorties) == 1
    short = run(api, hours=6)
    assert second != short
    got = api.get(f"/drift/{short}", headers=auth()).json()
    assert any("left out" in w for w in got["warnings"])


@pytest.mark.parametrize(
    "bad",
    [
        sortie("all", pod=1.0, area=EVERYWHERE),
        sortie(done_at=(T0 + timedelta(days=9)).isoformat()),
    ],
)
def test_a_report_that_cannot_be_used_is_not_saved(api: TestClient, bad: dict) -> None:
    run(api)
    got = update(api, sorties=[sortie("good"), bad])
    assert got.status_code == 422 and "nothing was saved" in got.json()["detail"]
    assert not api.app.state.store.evidence("c1").sorties


def test_an_id_cannot_be_reused_for_another_report(api: TestClient) -> None:
    run(api)
    assert update(api, sorties=[sortie()]).status_code == 200
    assert update(api, sorties=[sortie(pod=0.1)]).status_code == 409


def test_a_searcher_can_report_but_nothing_else(api: TestClient) -> None:
    job = run(api)
    assert update(api, "sea", sorties=[sortie()]).status_code == 200
    seen = {"id": "d1", "lat": 10, "lon": 85.3, "seen_at": T0.isoformat(), "kind": "debris"}
    assert update(api, "sea", sightings=[seen]).status_code == 200
    head = auth("sea")
    assert api.post("/drift", json={"case_id": "c1"}, headers=head).status_code == 403
    assert api.get(f"/drift/{job}", headers=head).status_code == 403
    plan = {"case_id": "c1", "at": T0.isoformat(), "teams": [TEAM]}
    assert api.post("/search/plan", json=plan, headers=head).status_code == 403
    assert update(api, "fam", sorties=[sortie("s2")]).status_code == 403


def test_a_searcher_needs_an_assignment(api: TestClient) -> None:
    run(api)
    api.app.state.store.assigned.clear()
    got = update(api, "sea", sorties=[sortie()])
    assert got.status_code == 403 and "assigned" in got.json()["detail"]
    assert update(api, "sea", case_id="c2", sorties=[sortie()]).status_code == 403
    assert not api.app.state.store.evidence("c1").sorties


def withdraw(api: TestClient, user: str = "ctl", **changes: object) -> object:
    body = {"case_id": "c1", "kind": "sortie", "id": "s1", "reason": "wrong area"} | changes
    return api.post("/search/withdraw", json=body, headers=auth(user))


def test_a_withdrawn_search_leaves_the_map_as_if_it_never_happened(api: TestClient) -> None:
    job = run(api)
    before = api.get(f"/drift/{job}", headers=auth()).json()
    assert update(api, sorties=[sortie()]).json()["cells"] != before["cells"]
    assert withdraw(api).json()["cells"] == before["cells"]
    assert withdraw(api).status_code == 200  # twice changes nothing
    retried = update(api, sorties=[sortie()]).json()
    assert retried["cells"] == before["cells"] and retried["withdrawn"] == ["s1"]
    assert any("withdrawn" in w for w in retried["warnings"])


def test_only_a_controller_can_withdraw_and_must_say_why(api: TestClient) -> None:
    run(api)
    update(api, sorties=[sortie()])
    assert withdraw(api, "sea").status_code == 403
    assert withdraw(api, reason="  ").status_code == 422
    assert withdraw(api, id="nothing").status_code == 404
    assert withdraw(api, kind="sighting").status_code == 404
    assert len(api.app.state.store.evidence("c1").sorties) == 1


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("post", "/drift"),
        ("get", "/drift/x"),
        ("post", "/search/plan"),
        ("post", "/search/update"),
        ("post", "/search/withdraw"),
    ],
)
def test_every_other_endpoint_needs_a_login(api: TestClient, method: str, path: str) -> None:
    assert api.request(method, path).status_code == 401


def test_unknown_things_and_missing_runs(api: TestClient) -> None:
    assert api.post("/drift", json={"case_id": "no"}, headers=auth()).status_code == 404
    assert api.get("/drift/no", headers=auth()).status_code == 404
    assert update(api, case_id="no", sorties=[sortie()]).status_code == 404
    assert update(api, sorties=[sortie()]).status_code == 409


@pytest.mark.parametrize(
    "bad",
    [
        {"sorties": []},
        {"sorties": [sortie(pod=1.5)]},
        {"sorties": [sortie(done_at="2020-01-01T12:00:00")]},  # no time zone
        {"sorties": [sortie(area=[[10, 85], [11, 85]])]},
        {"sorties": [sortie()], "hour": 99},
        {"sorties": [sortie()], "extra": 1},
    ],
)
def test_bad_input_is_refused(api: TestClient, bad: dict) -> None:
    run(api)
    assert update(api, **bad).status_code == 422


def test_the_host_check_is_public_and_needs_no_database(api: TestClient) -> None:
    api.app.state.store = api.app.state.worker.store = None
    assert api.get("/live").json() == {"status": "ok"}


def test_health_is_public_and_shows_the_forcing_dates(api: TestClient) -> None:
    got = api.get("/health").json()
    assert got["forcing"]["wind"] == ["2020-01-01T00:00:00Z", "2020-01-06T00:00:00Z"]
    assert (got["worker_alive"], got["queue_length"]) == (False, 0)


def test_only_the_web_app_may_call_from_a_browser(api: TestClient) -> None:
    ask = {"Access-Control-Request-Method": "POST", "Origin": "https://web.example"}
    got = api.options("/drift", headers=ask)
    assert got.headers["access-control-allow-origin"] == "https://web.example"
    other = api.options("/drift", headers=ask | {"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in other.headers


def test_the_worker_runs_with_the_app_and_a_bad_forcing_file_is_survived(tmp_path: Path) -> None:
    broken = tmp_path / "forcing.npz"
    broken.write_bytes(b"not a forcing file")
    app = create_app(Settings(forcing_path=broken, results_dir=tmp_path))
    with TestClient(app) as client:
        got = client.get("/health").json()
        assert got["worker_alive"] and got["forcing"] is None
    assert not app.state.worker.alive


def test_a_live_case_runs_up_to_the_present_and_a_replay_stays_at_72_h(api: TestClient) -> None:
    now = datetime.now(UTC)
    old = [("live", 100, True), ("new", 5, True), ("replay", 100, False), ("lost", 500, True)]
    api.app.state.store.add_cases(
        [Case(k, (10.0, 85.0), now - timedelta(hours=h), live=live) for k, h, live in old]
    )
    ask = {k: api.post("/drift", json={"case_id": k}, headers=auth()) for k, _, _ in old}
    assert [ask[k].json()["hours"] for k in ("live", "new", "replay")] == [101, 72, 72]
    assert ask["lost"].status_code == 422 and "start window" in ask["lost"].json()["detail"]


def test_a_deleted_run_says_to_run_the_drift_again(api: TestClient) -> None:
    job = run(api)
    results = api.app.state.results
    (results.folder / f"{job}.npz").unlink()
    got = api.get(f"/drift/{job}", headers=auth())
    assert got.status_code == 410 and "run the drift again" in got.json()["detail"]


def test_frames_cover_the_run_and_follow_the_reports(api: TestClient) -> None:
    job = run(api)
    got = api.get(f"/drift/{job}/frames", headers=auth()).json()
    assert [f["hour"] for f in got["frames"]] == list(range(25))
    assert got["hours"] == 24 and got["mode"] == "physics"
    last = got["frames"][-1]
    assert last["rings50"] and last["rings90"] and 0 < last["area50_km2"] < last["area90_km2"]
    assert last["area90_km2"] == api.get(f"/drift/{job}", headers=auth()).json()["area90_km2"]
    assert update(api, sorties=[sortie()]).status_code == 200
    after = api.get(f"/drift/{job}/frames?hour=24", headers=auth()).json()["frames"]
    assert len(after) == 1 and after[0]["centre"] != last["centre"]


def test_frames_are_for_the_controller_and_a_finished_run(api: TestClient) -> None:
    job = api.post("/drift", json={"case_id": "c1", "hours": 6}, headers=auth()).json()["job_id"]
    assert api.get(f"/drift/{job}/frames", headers=auth()).status_code == 409
    api.app.state.worker.run_once()
    assert api.get(f"/drift/{job}/frames", headers=auth("sea")).status_code == 403
    assert api.get(f"/drift/{job}/frames?hour=7", headers=auth()).status_code == 422
    assert api.get("/drift/nothing/frames", headers=auth()).status_code == 404


def test_a_long_run_has_a_frame_every_six_hours(tmp_path: Path) -> None:
    store = MemoryStore(roles=dict(ROLES))
    store.add_cases([Case("c1", (10.0, 85.0), T0)])
    forcing = Forcing(uniform(0.3, 0.0, hours=300), uniform(4.0, 0.0, hours=300))
    app = create_app(
        Settings(results_dir=tmp_path),
        store=store,
        verifier=Verifier(URL, SECRET),
        forcing=forcing,
        start_worker=False,
    )
    api = TestClient(app)
    job = run(api, hours=80)
    got = api.get(f"/drift/{job}/frames", headers=auth()).json()
    assert [f["hour"] for f in got["frames"]] == [*range(0, 79, 6), 80]


def test_a_report_can_be_sent_without_asking_for_the_map(api: TestClient) -> None:
    run(api)
    found_nothing = sortie()
    brief = update(api, sorties=[found_nothing], map=False).json()
    assert set(brief) == {"job_id", "withdrawn", "warnings"}
    with_map = update(api, sorties=[found_nothing]).json()  # the same report again
    assert brief["warnings"] == with_map["warnings"]
    assert with_map["cells"]["features"]


def start(api: TestClient, head: dict) -> object:
    return api.post("/drift", json={"case_id": "c1", "hours": 24}, headers=head)


@pytest.mark.parametrize(
    ("email", "limit"),
    [("", PER_PERSON), ("demo-controller@example.com", PER_DEMO_LOGIN)],
)
def test_drift_runs_are_limited_per_account(api: TestClient, email: str, limit: int) -> None:
    api.app.state.store.roles["other"] = "controller"
    head = auth(email=email)
    assert {start(api, head).status_code for _ in range(limit)} == {202}
    refused = start(api, head)
    assert refused.status_code == 429 and "too many drift runs" in refused.json()["detail"]
    assert 0 < int(refused.headers["Retry-After"]) <= WINDOW_S
    assert start(api, auth("other")).status_code == 202


def test_drift_is_allowed_again_after_the_window(api: TestClient) -> None:
    now = [0.0]
    api.app.state.limiter = RateLimiter(clock=lambda: now[0])
    for _ in range(PER_PERSON):
        start(api, auth())
    now[0] = WINDOW_S - 1
    assert start(api, auth()).status_code == 429
    now[0] = WINDOW_S
    assert start(api, auth()).status_code == 202


def test_a_run_that_cannot_start_is_not_counted(api: TestClient) -> None:
    for _ in range(PER_PERSON + 1):
        got = api.post("/drift", json={"case_id": "nope"}, headers=auth())
        assert got.status_code == 404
    assert start(api, auth()).status_code == 202
