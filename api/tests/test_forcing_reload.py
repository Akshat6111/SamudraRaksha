"""Tests for reloading the forcing and for deleting old drift results."""

from pathlib import Path

import httpx
import pytest
from jobs import clean_results
from main import create_app
from service.bucket import SupabaseBucket
from service.results import Results
from service.settings import Settings
from service.store import MemoryStore
from service.worker import RELOAD_RETRY_S, RELOAD_S, Worker
from sim.forcing import Forcing
from tests.uniform_cubes import uniform

FIRST = Forcing(uniform(0.1, 0.0), uniform(1.0, 0.0))
SECOND = Forcing(uniform(0.2, 0.0), uniform(2.0, 0.0))


def test_the_forcing_is_loaded_again_after_6_h_and_kept_when_that_fails(tmp_path: Path) -> None:
    loads = iter([FIRST, OSError("no network"), SECOND])

    def reload() -> Forcing:
        got = next(loads)
        if isinstance(got, Exception):
            raise got
        return got

    worker = Worker(MemoryStore(), Results(tmp_path), None, reload)
    worker.refresh(now=100.0)
    assert worker.forcing is FIRST
    worker.refresh(now=100.0 + RELOAD_S - 1)
    assert worker.forcing is FIRST
    worker.refresh(now=100.0 + RELOAD_S)  # the download fails
    assert worker.forcing is FIRST
    worker.refresh(now=100.0 + RELOAD_S + RELOAD_RETRY_S)
    assert worker.forcing is SECOND


def test_only_an_app_with_storage_and_no_local_file_downloads(tmp_path: Path) -> None:
    storage = {"supabase_url": "https://x.example", "secret_key": "k"}
    app = create_app(Settings(results_dir=tmp_path, **storage), start_worker=False)
    assert app.state.worker.reload is not None
    local = Settings(results_dir=tmp_path, forcing_path=tmp_path / "f.npz", **storage)
    assert create_app(local, start_worker=False).state.worker.reload is None
    none = Settings(results_dir=tmp_path)
    assert create_app(none, start_worker=False).state.worker.reload is None


@pytest.mark.parametrize(
    "answer",
    [httpx.Response(404), httpx.Response(400, json={"statusCode": "404", "error": "not_found"})],
)
def test_a_missing_file_is_told_apart_from_a_failed_download(
    tmp_path: Path, answer: httpx.Response
) -> None:
    client = httpx.Client(transport=httpx.MockTransport(lambda r: answer))
    with pytest.raises(FileNotFoundError):
        SupabaseBucket("https://x.example", "k", client=client).get("a.npz", tmp_path / "a")
    down = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(500)))
    with pytest.raises(httpx.HTTPStatusError):
        SupabaseBucket("https://x.example", "k", client=down).get("a.npz", tmp_path / "a")


def test_cleanup_deletes_what_the_database_names_and_counts_failures() -> None:
    asked: list[tuple[str, str]] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append((request.method, request.url.path))
        if request.method == "POST":
            return httpx.Response(200, json=["a.npz", "b.npz"])
        return httpx.Response(500 if request.url.path.endswith("b.npz") else 200)

    client = httpx.Client(transport=httpx.MockTransport(answer))
    assert clean_results.clean("https://x.example", "k", client) == (["a.npz", "b.npz"], 1)
    assert asked == [
        ("POST", "/rest/v1/rpc/stale_drift_results"),
        ("DELETE", "/storage/v1/object/drift-results/a.npz"),
        ("DELETE", "/storage/v1/object/drift-results/b.npz"),
    ]
    asked.clear()
    clean_results.clean("https://x.example", "k", client, dry_run=True)
    assert len(asked) == 1
