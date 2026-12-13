"""Vercel Python entry point: exposes the same ASGI app as the container.

Serverless instances have a read-only filesystem apart from /tmp, so the SQLite workspace lives in /tmp and is re-seeded on a
cold start (deterministic seed data, so results are identical). Monte Carlo jobs run synchronously because background threads do
not outlive a serverless request. Set HV_READ_ONLY=1 in the Vercel project for a public demo.
"""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ.setdefault("HV_DB_PATH", "/tmp/haritvahan.sqlite3")
os.environ.setdefault("HV_SYNC_JOBS", "1")
os.environ.setdefault("HV_DATA_DIR", str(ROOT / "data"))

from services.api.app import app  # noqa: E402  (module-level ASGI app)

__all__ = ["app"]
