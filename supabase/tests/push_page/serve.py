"""Serve the Web Push test page on localhost. Not product UI.

Run from the repo root:  api/.venv/Scripts/python supabase/tests/push_page/serve.py
then open http://localhost:8765
"""

import json
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.append(str(HERE.parents[2] / "scripts"))

from local_env import require  # noqa: E402

PORT = 8765
# only values that are public by design: the website ships the same three to every browser
NAMES = ("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "VAPID_PUBLIC_KEY")
FILES = {"/": "index.html", "/index.html": "index.html", "/sw.js": "sw.js"}


class Handler(SimpleHTTPRequestHandler):
    """The page, its service worker and the public settings; nothing else."""

    def do_GET(self) -> None:  # noqa: N802 (the base class's name)
        """Answer the three known paths."""
        if self.path == "/config.json":
            body = json.dumps(dict(zip(NAMES, require(*NAMES), strict=True))).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path in FILES:
            self.path = "/" + FILES[self.path]
            super().do_GET()
        else:
            self.send_error(404)


if __name__ == "__main__":
    print(f"http://localhost:{PORT}")
    ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(HERE))).serve_forever()
