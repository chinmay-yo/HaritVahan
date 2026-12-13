"""Security and licence checks before release (agents.md §8.1): secrets, uploads, access modes, source rights."""
import json
import re
import subprocess
import zipfile
import io
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SECRET_PATTERNS = [
    re.compile(r"ghp_[A-Za-z0-9]{30,}"),
    re.compile(r"github_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----"),
    re.compile(r"AKIA[0-9A-Z]{16}"),
]


def _tracked_files() -> list[Path]:
    try:
        out = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.split()
        return [ROOT / f for f in out]
    except Exception:  # not a git checkout (e.g. inside the container): scan the source tree
        return [p for p in ROOT.rglob("*") if p.is_file() and "node_modules" not in p.parts and ".git" not in p.parts]


def test_no_credentials_are_committed():
    hits = []
    for p in _tracked_files():
        if p.suffix in {".woff", ".png", ".jpg", ".pdf", ".pptx", ".gz", ".zip", ".sqlite3"} or not p.exists():
            continue
        try:
            text = p.read_text(errors="ignore")
        except (IsADirectoryError, OSError):
            continue
        for pat in SECRET_PATTERNS:
            if pat.search(text):
                hits.append(f"{p.relative_to(ROOT)}: {pat.pattern}")
    assert not hits, f"possible credentials committed: {hits}"


def test_oversized_upload_is_rejected_without_a_new_version(api):
    before = api.get("/api/v1/studies/ST-LFP-CASE").json()["current_version_id"]
    big = b"exchange_id,process_id\n" + b"X" * (2 * 1024 * 1024 + 10)
    r = api.post("/api/v1/studies/ST-LFP-CASE/ingest", files={"file": ("big.csv", big, "text/csv")}, data={"mode": "append"})
    assert r.status_code in (400, 413)
    assert "error" in r.json()
    assert api.get("/api/v1/studies/ST-LFP-CASE").json()["current_version_id"] == before


def test_non_redistributable_sources_are_exported_as_metadata_only(api):
    r = api.get("/api/v1/studies/ST-LFP-CASE/export", params={"format": "zip"})
    assert r.status_code == 200
    with zipfile.ZipFile(io.BytesIO(r.content)) as z:
        pkg = json.loads(z.read(next(n for n in z.namelist() if n.endswith("package.json"))))
    restricted = [s for s in pkg["sources"] if not s.get("redistribution_allowed")]
    assert restricted, "the case study cites licence-restricted sources"
    assert all(s.get("raw_content_included") is False for s in pkg["sources"])


def test_user_sources_start_pending_and_cannot_shadow_the_register(api):
    rec = {"source_id": "SRC-USER-TEST-1", "title": "Test PDF", "publisher": "Test", "source_type": "TECHNICAL_REPORT",
           "access_method": "PUBLIC_WEB_PDF", "licence": "unknown", "retrieved_at": "2026-12-13", "url": "https://example.org/x.pdf"}
    r = api.post("/api/v1/reference/sources", json=rec)
    assert r.status_code in (200, 201) and r.json()["status"] == "PENDING_APPROVAL"
    dup = api.post("/api/v1/reference/sources", json=rec | {"source_id": "SRC-CEA-V22"})
    assert dup.status_code == 409


def test_security_headers_on_static_and_api(api):
    for path in ("/api/v1/health", "/"):
        r = api.get(path)
        csp = r.headers.get("content-security-policy", "")
        assert "script-src 'self'" in csp and "frame-ancestors 'none'" in csp
        assert r.headers.get("x-content-type-options") == "nosniff"
