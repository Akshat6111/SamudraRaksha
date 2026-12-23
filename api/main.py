"""The drift API. Start with:  uvicorn main:app --workers 1

One process only: the drift worker is a thread inside it. Configuration comes from environment
variables (see ``.env.example``); without ``DATABASE_URL`` everything is kept in memory.
Locally: ``uvicorn main:app --env-file ../.env``.
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from service.auth import Verifier
from service.bucket import Bucket, SupabaseBucket
from service.postgres_store import PostgresStore
from service.results import Results
from service.routes import router
from service.settings import Settings
from service.store import MemoryStore, Store
from service.worker import Worker
from sim.forcing import Forcing, ForecastForcing

log = logging.getLogger(__name__)


def create_app(
    settings: Settings | None = None,
    store: Store | None = None,
    verifier: Verifier | None = None,
    forcing: Forcing | None = None,
    start_worker: bool = True,
) -> FastAPI:
    """Build the app; anything not given is made from the settings."""
    settings = settings or Settings.from_env()
    store = store or _make_store(settings)
    results = Results(settings.results_dir, _make_bucket(settings))
    worker = Worker(store, results, forcing or _load_forcing(settings))

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if isinstance(store, MemoryStore):
            log.warning("cases and jobs are kept in memory only (no DATABASE_URL)")
        if start_worker:
            worker.start()
        yield
        worker.stop()
        if isinstance(store, PostgresStore):
            store.close()

    app = FastAPI(title="SamudraRaksha drift API", lifespan=lifespan)
    app.state.store = store
    app.state.results = results
    app.state.worker = worker
    app.state.verifier = verifier or Verifier.from_settings(settings)
    app.add_middleware(GZipMiddleware, minimum_size=1000)
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=list(settings.cors_origins),
            allow_methods=["GET", "POST"],
            allow_headers=["Authorization", "Content-Type"],
        )
    app.include_router(router)
    return app


def _make_store(settings: Settings) -> Store:
    if settings.database_url:
        return PostgresStore(settings.database_url)
    return MemoryStore()


def _make_bucket(settings: Settings) -> Bucket | None:
    """Only with a database: results in memory-only mode have nothing to outlive."""
    if settings.database_url and settings.supabase_url and settings.secret_key:
        return SupabaseBucket(settings.supabase_url, settings.secret_key)
    return None


def _load_forcing(settings: Settings) -> Forcing | None:
    """A missing or broken file does not stop the server; /health and jobs report it."""
    if settings.forcing_path is None:
        return None
    try:
        return ForecastForcing.load(settings.forcing_path)
    except (OSError, KeyError, ValueError):
        log.exception("cannot read the forcing file %s", settings.forcing_path)
        return None


app = create_app()
