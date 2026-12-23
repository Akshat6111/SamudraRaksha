"""Save each run's particle paths, so later updates use exactly the cloud that was shown.

One ``.npz`` file per job, about 3 MB. With a bucket, the file is also uploaded and the folder is
only a cache, so a run survives a restart on a host whose disk does not. Compressing would save
about 0.9 MB but add 0.3 s to every run.
"""

import json
import uuid
from pathlib import Path

import numpy as np
from sim.engine import DriftResult

from service.bucket import Bucket

TEXT_FIELDS = ("mode", "reason", "land_share", "left_box_share", "warnings")
ARRAY_FIELDS = ("lat", "lon", "weights")


class Results:
    """Drift results keyed by job id."""

    def __init__(self, folder: Path, bucket: Bucket | None = None) -> None:
        self.folder = folder
        self.bucket = bucket

    def save(self, job_id: str, result: DriftResult) -> None:
        meta = json.dumps({name: getattr(result, name) for name in TEXT_FIELDS})
        arrays = {name: getattr(result, name) for name in ARRAY_FIELDS}
        part = self._part(job_id)
        np.savez(part, times=result.times.astype("int64"), meta=meta, **arrays)
        if self.bucket:
            self.bucket.put(f"{job_id}.npz", part)
        part.replace(self._path(job_id))  # readers never see a half-written file

    def load(self, job_id: str) -> DriftResult:
        path = self._path(job_id)
        if not path.exists() and self.bucket:
            part = self._part(job_id)
            self.bucket.get(f"{job_id}.npz", part)
            part.replace(path)
        with np.load(path, allow_pickle=False) as file:
            return DriftResult(
                times=file["times"].astype("datetime64[ns]"),
                **{name: file[name] for name in ARRAY_FIELDS},
                **json.loads(str(file["meta"])),
            )

    def _path(self, job_id: str) -> Path:
        return self.folder / f"{job_id}.npz"

    def _part(self, job_id: str) -> Path:
        self.folder.mkdir(parents=True, exist_ok=True)
        return self.folder / f"{job_id}.{uuid.uuid4().hex}.part.npz"
