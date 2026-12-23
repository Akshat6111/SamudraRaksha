"""Read settings from the environment or the repo's .env, without ever printing a value."""

import os
from pathlib import Path

from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[1]


def require(*names: str) -> list[str]:
    """The values in order; exits naming the ones that are missing."""
    file = dotenv_values(ROOT / ".env")
    values = [os.environ.get(name) or file.get(name) or "" for name in names]
    missing = [name for name, value in zip(names, values, strict=True) if not value]
    if missing:
        raise SystemExit(f"set these in .env first: {', '.join(missing)}")
    return values
