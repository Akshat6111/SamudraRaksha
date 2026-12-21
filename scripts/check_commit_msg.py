"""commit-msg hook: block AI attribution lines and enforce Conventional Commits."""

import re
import sys

BLOCKED = re.compile(
    r"co-authored-by:.*(claude|anthropic|noreply@anthropic\.com)|generated with .*claude|🤖",
    re.IGNORECASE,
)
CONVENTIONAL = re.compile(
    r"^(feat|fix|test|docs|chore|refactor|perf|style|data|ci|build)(\([a-z0-9-]+\))?: .{3,}"
)


def main(path: str) -> int:
    with open(path, encoding="utf-8") as f:
        msg = f.read()
    lines = [line for line in msg.splitlines() if not line.startswith("#")]
    if any(BLOCKED.search(line) for line in lines):
        print(
            "✗ Commit rejected: remove AI attribution lines "
            "(Co-Authored-By / Generated with ...)."
        )
        return 1
    first = next((line for line in lines if line.strip()), "")
    if not CONVENTIONAL.match(first) and not first.startswith(("Merge ", "Revert ")):
        print("✗ Commit rejected: use Conventional Commits, e.g. 'feat(api): add drift job queue'.")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
