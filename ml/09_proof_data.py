"""Step 3.8: write web/lib/proof/results.json from the saved test results.

Run from the repo root:
    python ml/09_proof_data.py
It only reads data/model_test.json, data/physics_test_coverage.json and data/replay_check.json.
It does not run the test split again.
"""

import json
from pathlib import Path

from proof_data import build

ML = Path(__file__).parent
DATA = ML / "data"
TARGET = ML.parent / "web" / "lib" / "proof" / "results.json"


def main() -> None:
    """Write the file the page is built from."""
    saved = (
        json.loads((DATA / f"{name}.json").read_text(encoding="utf-8"))
        for name in ("model_test", "physics_test_coverage", "replay_check")
    )
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    TARGET.write_text(json.dumps(build(*saved), indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"wrote {TARGET}")


if __name__ == "__main__":
    main()
