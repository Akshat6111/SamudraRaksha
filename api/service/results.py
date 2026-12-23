"""Save each run's particle paths, so later updates use exactly the cloud that was shown.

One ``.npz`` file per job in a folder; Step 2.3 moves them to Supabase Storage.
"""

import json
from pathlib import Path

import numpy as np
from sim.engine import DriftResult

TEXT_FIELDS = ("mode", "reason", "land_share", "left_box_share", "warnings")
ARRAY_FIELDS = ("lat", "lon", "weights")


class Results:
    """Drift results on disk, keyed by job id."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder

    def save(self, job_id: str, result: DriftResult) -> None:
        self.folder.mkdir(parents=True, exist_ok=True)
        meta = json.dumps({name: getattr(result, name) for name in TEXT_FIELDS})
        part = self.folder / f"{job_id}.part.npz"
        arrays = {name: getattr(result, name) for name in ARRAY_FIELDS}
        np.savez(part, times=result.times.astype("int64"), meta=meta, **arrays)
        part.replace(self.folder / f"{job_id}.npz")  # readers never see a half-written file

    def load(self, job_id: str) -> DriftResult:
        with np.load(self.folder / f"{job_id}.npz", allow_pickle=False) as file:
            return DriftResult(
                times=file["times"].astype("datetime64[ns]"),
                **{name: file[name] for name in ARRAY_FIELDS},
                **json.loads(str(file["meta"])),
            )
