"""All configuration, read from environment variables so any host can set it."""

import os
import tempfile
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import Self


@dataclass(frozen=True)
class Settings:
    """What the service needs to know about where it runs."""

    supabase_url: str = ""
    # secrets are kept out of repr, so a logged Settings cannot leak them
    jwt_secret: str = field(default="", repr=False)  # only for shared-secret token signing
    secret_key: str = field(default="", repr=False)  # Supabase secret key, for Storage
    database_url: str = field(default="", repr=False)
    forcing_path: Path | None = None
    results_dir: Path = Path(tempfile.gettempdir()) / "samudraraksha-results"
    cors_origins: tuple[str, ...] = ()

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> Self:
        """Read the variables listed in ``.env.example``; empty ones keep the default."""
        env = os.environ if env is None else env
        forcing = env.get("FORCING_PATH", "")
        results = env.get("RESULTS_DIR", "")
        origins = env.get("CORS_ORIGINS", "").split(",")
        return cls(
            supabase_url=env.get("SUPABASE_URL", "").rstrip("/"),
            jwt_secret=env.get("SUPABASE_JWT_SECRET", ""),
            secret_key=env.get("SUPABASE_SECRET_KEY", ""),
            database_url=env.get("DATABASE_URL", ""),
            forcing_path=Path(forcing) if forcing else None,
            results_dir=Path(results) if results else cls.results_dir,
            cors_origins=tuple(o.strip().rstrip("/") for o in origins if o.strip()),
        )
