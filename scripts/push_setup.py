"""Set up Web Push: VAPID keys, the Edge Function and the token the database calls it with.

Needs the migrations applied and `npx supabase@3.8.0 login` done once. Safe to run again: the
VAPID keys are kept (new ones would break every subscription) and the token is replaced.
Run from the repo root:  api/.venv/Scripts/python scripts/push_setup.py
"""

import base64
import secrets
import tempfile
from pathlib import Path
from urllib.parse import urlsplit

import psycopg
import supabase_cli
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from dotenv import dotenv_values, set_key
from local_env import ROOT, require

FUNCTION = "send-push"
# push services require a contact in every message; the repository, not a personal address
SUBJECT = "https://github.com/Akshat6111/SamudraRaksha"


def main() -> None:
    """Make the keys, set the function's secrets, deploy it and store its address."""
    url, database = require("SUPABASE_URL", "DATABASE_URL")
    ref = urlsplit(url).hostname.split(".")[0]
    public, private = _vapid_keys(ROOT / ".env")
    token = secrets.token_urlsafe(32)
    values = {
        "PUSH_TOKEN": token,
        "VAPID_PUBLIC_KEY": public,
        "VAPID_PRIVATE_KEY": private,
        "VAPID_SUBJECT": SUBJECT,
    }
    with tempfile.TemporaryDirectory() as folder:  # not on the command line, where it shows
        file = Path(folder) / "function.env"
        file.write_text("".join(f"{k}={v}\n" for k, v in values.items()), encoding="utf-8")
        # --yes: the CLI cannot ask when its output is captured; running this script is the consent
        supabase_cli.run(
            ["secrets", "set", f"--remote={ref}", f"--env-file={file}", "--yes"], [token, private]
        )
    supabase_cli.run(["functions", "deploy", FUNCTION, f"--remote={ref}", "--use-api", "--yes"])
    address = f"{url.rstrip('/')}/functions/v1/{FUNCTION}"
    _store(database, {"push_url": address, "push_token": token})
    print(f"deployed {FUNCTION}; its address and token are in Vault")


def _vapid_keys(env_file: Path) -> tuple[str, str]:
    """The keys in ``.env``, made and written there the first time."""
    known = dotenv_values(env_file)
    public, private = known.get("VAPID_PUBLIC_KEY"), known.get("VAPID_PRIVATE_KEY")
    if not (public and private):
        key = ec.generate_private_key(ec.SECP256R1())
        public = _b64(key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint))
        private = _b64(key.private_numbers().private_value.to_bytes(32, "big"))
        for name, value in (
            ("VAPID_PUBLIC_KEY", public),
            ("VAPID_PRIVATE_KEY", private),
            ("VAPID_SUBJECT", SUBJECT),
            ("NEXT_PUBLIC_VAPID_PUBLIC_KEY", public),
        ):
            set_key(env_file, name, value, quote_mode="never")
        print("made new VAPID keys in .env")
    return public, private


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _store(database: str, values: dict[str, str]) -> None:
    with psycopg.connect(database) as conn:
        for name, value in values.items():
            row = conn.execute("select id from vault.secrets where name = %s", (name,)).fetchone()
            if row:
                conn.execute("select vault.update_secret(%s, %s)", (row[0], value))
            else:
                conn.execute("select vault.create_secret(%s, %s)", (value, name))


if __name__ == "__main__":
    main()
