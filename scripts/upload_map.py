"""Upload the map files made by web/scripts/build_tiles.py to the public "map" bucket.

Run from the repo root:  api/.venv/Scripts/python scripts/upload_map.py
"""

import httpx
from local_env import ROOT, require

TILES = ROOT / "ml" / "data" / "tiles"
# a changed file gets a new version number, so browsers can keep the old one for a long time
FILES = {"coast.pmtiles": "coast-v1.pmtiles", "depth.pmtiles": "depth-v1.pmtiles"}
TIMEOUT_S = 600


def main() -> None:
    """Upload both files, then check that the public URL answers a range request."""
    url, secret = require("SUPABASE_URL", "SUPABASE_SECRET_KEY")
    url = url.rstrip("/")
    missing = [name for name in FILES if not (TILES / name).exists()]
    if missing:
        raise SystemExit(f"run web/scripts/build_tiles.py first: {', '.join(missing)} missing")
    headers = {
        "apikey": secret,
        "content-type": "application/octet-stream",
        "cache-control": "max-age=31536000",
        "x-upsert": "true",
    }
    for source, name in FILES.items():
        data = (TILES / source).read_bytes()
        reply = httpx.post(
            f"{url}/storage/v1/object/map/{name}",
            content=data,
            headers=headers,
            timeout=TIMEOUT_S,
        )
        if reply.is_error:
            raise SystemExit(f"{name}: HTTP {reply.status_code} {reply.text[:200]}")
        public = f"{url}/storage/v1/object/public/map/{name}"
        check = httpx.get(
            public, headers={"Range": "bytes=0-6", "Origin": "http://localhost:3000"}, timeout=60
        )
        print(
            f"{name}: {len(data) / 1024 / 1024:.1f} MB uploaded; public range request "
            f"HTTP {check.status_code}, starts {check.content!r}, "
            f"CORS {check.headers.get('access-control-allow-origin')}"
        )


if __name__ == "__main__":
    main()
