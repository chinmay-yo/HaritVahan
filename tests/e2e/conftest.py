"""End-to-end fixtures: a real uvicorn server (temp SQLite) serving the built web app, driven by Playwright + Chrome.

Run with:  HV_E2E=1 python3 -m pytest tests/e2e -q
Needs: apps/web/dist (run `node apps/web/build.mjs`), Playwright for Python, and a Chrome/Chromium binary
(HV_CHROME, default /usr/bin/google-chrome; falls back to Playwright's bundled Chromium).
"""
from __future__ import annotations

import os
import socket
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "apps" / "web" / "dist" / "index.html"

if os.environ.get("HV_E2E") != "1":
    pytest.skip("End-to-end tests run only with HV_E2E=1 (they start a server and a browser)", allow_module_level=True)

playwright_sync = pytest.importorskip("playwright.sync_api")


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="session")
def server(tmp_path_factory):
    if not DIST.exists():
        pytest.fail("apps/web/dist is missing: build the web app first (node apps/web/build.mjs)")
    port = _free_port()
    db = tmp_path_factory.mktemp("e2e") / "e2e.sqlite3"
    env = {**os.environ, "HV_DB_PATH": str(db), "PYTHONPATH": str(ROOT)}
    env.pop("HV_NO_AUTOAPP", None)
    env.pop("HV_READ_ONLY", None)
    proc = subprocess.Popen([sys.executable, "-m", "uvicorn", "services.api.app:app", "--host", "127.0.0.1", "--port", str(port), "--log-level", "warning"],
                            cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    base = f"http://127.0.0.1:{port}"
    for _ in range(120):
        try:
            with urllib.request.urlopen(f"{base}/api/v1/health", timeout=1) as r:
                if r.status == 200:
                    break
        except Exception:
            time.sleep(0.25)
    else:
        proc.kill()
        out = proc.stdout.read().decode() if proc.stdout else ""
        pytest.fail(f"server did not start:\n{out}")
    yield base
    proc.terminate()
    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill()


@pytest.fixture(scope="session")
def browser():
    with playwright_sync.sync_playwright() as p:
        exe = os.environ.get("HV_CHROME", "/usr/bin/google-chrome")
        kwargs = {"args": ["--no-sandbox"]}
        if Path(exe).exists():
            kwargs["executable_path"] = exe
        b = p.chromium.launch(**kwargs)
        yield b
        b.close()


@pytest.fixture()
def page(browser, server):
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    pg = ctx.new_page()
    errors: list[str] = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.set_default_timeout(15000)
    pg.base = server  # type: ignore[attr-defined]
    pg.js_errors = errors  # type: ignore[attr-defined]
    yield pg
    ctx.close()
    assert not errors, f"Uncaught page errors: {errors}"
