"""Apply supabase/migrations to the database in DATABASE_URL, without showing its password.

Run from the repo root:  api/.venv/Scripts/python scripts/db_push.py [--dry-run]
"""

import argparse
import shutil
import subprocess
from pathlib import Path
from urllib.parse import unquote, urlsplit

from local_env import ROOT, require

CLI = "supabase@3.8.0"


def main() -> None:
    """Run ``supabase db push`` and hide the connection string in its output."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    (url,) = require("DATABASE_URL")
    # npm on Windows passes arguments through cmd.exe, which rewrites %..% sequences
    if "%" in url:
        raise SystemExit("reset the database password to letters and digits only, then retry")
    node = shutil.which("node")
    if node is None:
        raise SystemExit("Node.js is needed")
    npx = Path(node).parent / "node_modules" / "npm" / "bin" / "npx-cli.js"
    command = [node, str(npx), "--yes", CLI, "db", "push", f"--remote={url}"]
    command += ["--dry-run"] if args.dry_run else ["--yes"]
    done = subprocess.run(
        command, cwd=ROOT, capture_output=True, encoding="utf-8", errors="replace", check=False
    )
    password = urlsplit(url).password or ""
    out = done.stdout + done.stderr
    for secret in (url, password, unquote(password)):
        if secret:
            out = out.replace(secret, "***")
    print(out)
    raise SystemExit(done.returncode)


if __name__ == "__main__":
    main()
