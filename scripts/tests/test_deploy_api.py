"""Tests for the deploy command: when it may run and what it sends."""

from pathlib import Path

import pytest
from deploy_api import ci_passed, ssh_command

GREEN = {"status": "completed", "conclusion": "success"}
RED = {"status": "completed", "conclusion": "failure"}
RUNNING = {"status": "in_progress", "conclusion": ""}


@pytest.mark.parametrize(
    ("runs", "passed"),
    [([], False), ([GREEN], True), ([RED, GREEN], False), ([RUNNING, GREEN], False)],
)
def test_only_the_newest_green_ci_run_counts(runs: list[dict[str, str]], passed: bool) -> None:
    assert ci_passed(runs) is passed


def test_the_ssh_call_uses_one_key_and_the_exact_commit() -> None:
    command = ssh_command("api.example.com", Path("key"), "a" * 40)
    assert command[:5] == ["ssh", "-i", "key", "-o", "IdentitiesOnly=yes"]
    assert command[5] == "ubuntu@api.example.com"
    assert command[6].endswith("deploy.sh " + "a" * 40)
    assert ssh_command("1.2.3.4", Path("key"), "b" * 40, True)[6].endswith("--test-rollback")


@pytest.mark.parametrize("host", ["-oProxyCommand=x", "a b", "x;reboot", ""])
def test_a_strange_host_is_refused(host: str) -> None:
    with pytest.raises(ValueError):
        ssh_command(host, Path("key"), "a" * 40)
