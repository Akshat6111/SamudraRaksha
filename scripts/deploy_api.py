"""Deploy one commit of the drift API to the Oracle server, over SSH from this laptop.

Run from the repo root, in your own terminal (SSH asks for the key's passphrase):
  api/.venv/Scripts/python scripts/deploy_api.py --host api.samudraraksha.tech
It deploys ``origin/main`` unless ``--commit`` says otherwise, and only if CI passed for it.
The private key never leaves the laptop.
"""

import argparse
import json
import re
import subprocess
from pathlib import Path

KEY = Path.home() / ".ssh" / "samudraraksha_oracle"
REMOTE_SCRIPT = "/opt/samudraraksha/deploy/oracle/deploy.sh"
HOST = re.compile(r"[A-Za-z0-9][A-Za-z0-9.-]*")


def ci_passed(runs: list[dict[str, str]]) -> bool:
    """Whether the newest CI run of a commit (``gh`` lists it first) finished green."""
    return bool(runs) and runs[0]["status"] == "completed" and runs[0]["conclusion"] == "success"


def ssh_command(host: str, key: Path, commit: str, test_rollback: bool = False) -> list[str]:
    """The SSH call that runs ``deploy.sh`` on the server."""
    if not HOST.fullmatch(host):
        raise ValueError(f"not a host name or address: {host}")
    remote = f"sudo bash {REMOTE_SCRIPT} {commit}"
    if test_rollback:
        remote += " --test-rollback"
    # only this key, so fail2ban does not count other keys as failed logins
    options = ["-i", str(key), "-o", "IdentitiesOnly=yes"]
    return ["ssh", *options, f"ubuntu@{host}", remote]


def _output(*command: str) -> str:
    return subprocess.run(command, check=True, capture_output=True, text=True).stdout.strip()


def main() -> None:
    """Find the commit, check CI, ask, then deploy."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", required=True, help="the server's name or address")
    parser.add_argument("--commit", default="origin/main")
    parser.add_argument("--key", type=Path, default=KEY)
    parser.add_argument("--test-rollback", action="store_true", help="fail the check on purpose")
    args = parser.parse_args()

    _output("git", "fetch", "--quiet", "origin")
    commit = _output("git", "rev-parse", "--verify", f"{args.commit}^{{commit}}")
    runs = json.loads(
        _output(
            "gh",
            "run",
            "list",
            "--workflow",
            "ci.yml",
            "--commit",
            commit,
            "--json",
            "status,conclusion",
        )
    )
    if not ci_passed(runs):
        raise SystemExit(f"CI has not passed for {commit[:7]}, so nothing was deployed")
    print(_output("git", "log", "-1", "--format=%h %s", commit))
    if input(f"Deploy this to {args.host}? [y/N] ").strip().lower() != "y":
        raise SystemExit("nothing was deployed")
    command = ssh_command(args.host, args.key, commit, args.test_rollback)
    raise SystemExit(subprocess.run(command).returncode)


if __name__ == "__main__":
    main()
