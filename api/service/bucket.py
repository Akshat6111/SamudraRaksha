"""Upload and download files in a private Supabase Storage bucket, with the secret key."""

from pathlib import Path
from typing import Protocol

import httpx

RESULTS_BUCKET = "drift-results"
FORCING_BUCKET = "forcing"
FORCING_FILE = "forcing_latest.npz"
TIMEOUT_S = 60


class Bucket(Protocol):
    """Somewhere to keep files that must outlive the server."""

    def put(self, name: str, source: Path) -> None: ...
    def get(self, name: str, target: Path) -> None: ...


class SupabaseBucket:
    """One bucket of a Supabase project.

    Raises ``FileNotFoundError`` for a download of a missing file and ``httpx.HTTPError`` when a
    transfer fails.
    """

    def __init__(
        self,
        supabase_url: str,
        secret_key: str,
        bucket: str = RESULTS_BUCKET,
        client: httpx.Client | None = None,
    ) -> None:
        self.base = f"{supabase_url}/storage/v1/object/{bucket}"
        # the new secret keys go in "apikey"; they are not tokens for "Authorization"
        self._headers = {"apikey": secret_key}
        self._client = client or httpx.Client(timeout=TIMEOUT_S)

    def put(self, name: str, source: Path) -> None:
        extra = {"content-type": "application/octet-stream", "x-upsert": "true"}
        self._client.post(
            f"{self.base}/{name}", content=source.read_bytes(), headers=self._headers | extra
        ).raise_for_status()

    def get(self, name: str, target: Path) -> None:
        reply = self._client.get(f"{self.base}/{name}", headers=self._headers)
        if _is_missing(reply):
            raise FileNotFoundError(name)
        reply.raise_for_status()
        target.write_bytes(reply.content)

    def delete(self, name: str) -> None:
        self._client.delete(f"{self.base}/{name}", headers=self._headers).raise_for_status()


def _is_missing(reply: httpx.Response) -> bool:
    """Storage answers a missing object with 404, or with 400 and the 404 inside the body."""
    if reply.status_code == 404:
        return True
    if reply.status_code != 400:
        return False
    try:
        return str(reply.json().get("statusCode")) == "404"
    except (ValueError, AttributeError):
        return False
