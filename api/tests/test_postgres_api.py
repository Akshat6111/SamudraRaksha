"""The whole flow over HTTP with the real database: assignment, reports and withdrawal."""

from collections.abc import Iterator
from datetime import timedelta
from pathlib import Path

import pytest
from database import T0, Scratch
from fastapi.testclient import TestClient
from main import create_app
from service.auth import Verifier
from service.settings import Settings
from sim.forcing import Forcing
from test_api import SECRET, URL, auth, sortie
from uniform_cubes import uniform


@pytest.fixture
def scratch() -> Iterator[Scratch]:
    made = Scratch()
    try:
        yield made
    finally:
        made.close()


def test_drift_report_and_withdraw(scratch: Scratch, tmp_path: Path) -> None:
    controller, searcher = scratch.user("controller"), scratch.user("searcher")
    case = scratch.case()
    app = create_app(
        Settings(results_dir=tmp_path),
        store=scratch.store,
        verifier=Verifier(URL, SECRET),
        forcing=Forcing(uniform(0.3, 0.0), uniform(4.0, 0.0)),
        start_worker=False,
    )
    api = TestClient(app)
    head = auth(controller)
    job = api.post("/drift", json={"case_id": case, "hours": 24}, headers=head).json()["job_id"]
    assert app.state.worker.run_once()
    before = api.get(f"/drift/{job}", headers=head).json()
    assert before["status"] == "done"
    report = {
        "case_id": case,
        "sorties": [sortie(done_at=(T0 + timedelta(hours=12)).isoformat())],
    }

    def send() -> object:
        return api.post("/search/update", json=report, headers=auth(searcher))

    assert send().status_code == 403  # not assigned yet
    team = scratch.assign(searcher, case)
    after = send().json()
    assert after["cells"] != before["cells"] and after["withdrawn"] == []
    assert scratch.sql(
        "select team_id::text, reported_by::text from public.search_sorties where case_id = %s",
        case,
    ) == [(team, searcher)]
    withdraw = {"case_id": case, "kind": "sortie", "id": "s1", "reason": "wrong grid square"}
    assert api.post("/search/withdraw", json=withdraw, headers=auth(searcher)).status_code == 403
    undone = api.post("/search/withdraw", json=withdraw, headers=head).json()
    assert undone["cells"] == before["cells"]
    retried = send().json()
    assert retried["withdrawn"] == ["s1"] and retried["cells"] == before["cells"]
