"""Vercel Python entry point: exposes the same ASGI app as the container.

Vercel runs this as a stateless function. Each copy keeps its SQLite workspace in /tmp and seeds it when it starts (about a
second). Seeded studies, versions and runs get stable IDs, so every copy answers the same request the same way, whichever copy
Vercel picks. Two defaults follow from that:

* HV_READ_ONLY=1: editing (new studies, imports, notes, added cars) is refused, because an edit would live only in the /tmp of
  one copy. Calculations, Monte Carlo, comparisons, validation and exports stay open. Setting HV_READ_ONLY=0 in the project's
  environment variables allows editing anyway; edits then disappear whenever Vercel replaces the copy.
* HV_SYNC_JOBS=1: Monte Carlo jobs finish inside the request, because background threads do not outlive it.
"""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ.setdefault("HV_DB_PATH", f"/tmp/haritvahan-{os.getpid()}.sqlite3")  # one file per process: no two processes seed the same file
os.environ.setdefault("HV_SYNC_JOBS", "1")
os.environ.setdefault("HV_READ_ONLY", "1")
os.environ.setdefault("HV_DATA_DIR", str(ROOT / "data"))

from services.api.app import app  # noqa: E402  (module-level ASGI app)

__all__ = ["app"]
