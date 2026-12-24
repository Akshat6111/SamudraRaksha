"""Apply supabase/migrations to the database in DATABASE_URL, without showing its password.

Run from the repo root:  api/.venv/Scripts/python scripts/db_push.py [--dry-run]
"""

import argparse
from urllib.parse import unquote, urlsplit

import supabase_cli
from local_env import require


def main() -> None:
    """Run ``supabase db push`` and hide the connection string in its output."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    (url,) = require("DATABASE_URL")
    # npm on Windows passes arguments through cmd.exe, which rewrites %..% sequences
    if "%" in url:
        raise SystemExit("reset the database password to letters and digits only, then retry")
    password = urlsplit(url).password or ""
    command = ["db", "push", f"--remote={url}"]
    command += ["--dry-run"] if args.dry_run else ["--yes"]
    supabase_cli.run(command, [url, password, unquote(password)])


if __name__ == "__main__":
    main()
