"""Run the Supabase CLI through npx, hiding secrets in what it prints."""

import shutil
import subprocess
from collections.abc import Iterable
from pathlib import Path

from local_env import ROOT

CLI = "supabase@3.8.0"


def run(arguments: list[str], hide: Iterable[str] = ()) -> None:
    """Run one command in the repo root; exits with the CLI's code if it fails."""
    node = shutil.which("node")
    if node is None:
        raise SystemExit("Node.js is needed")
    npx = Path(node).parent / "node_modules" / "npm" / "bin" / "npx-cli.js"
    done = subprocess.run(
        [node, str(npx), "--yes", CLI, *arguments],
        cwd=ROOT,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    out = done.stdout + done.stderr
    for secret in hide:
        if secret:
            out = out.replace(secret, "***")
    print(out)
    if done.returncode:
        raise SystemExit(done.returncode)
