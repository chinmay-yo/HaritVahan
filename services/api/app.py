"""ASGI application factory.

    uvicorn services.api.app:app --host 0.0.0.0 --port 8000

Serves the versioned API under /api/v1 and the built workbench (apps/web/dist) at /.
"""
from __future__ import annotations

import os
from pathlib import Path

from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.gzip import GZipMiddleware
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, Response
from starlette.routing import Mount, Route
from starlette.staticfiles import StaticFiles

from .application import Workbench
from .db import Database
from .openapi import DOCS_CSS, DOCS_HTML, DOCS_JS, build_openapi
from .routes import build_routes
from .security import SecurityHeadersMiddleware
from .seed import seed

ROOT = Path(__file__).resolve().parents[2]
WEB_DIST = Path(os.environ.get("HV_WEB_DIST", ROOT / "apps" / "web" / "dist"))

FALLBACK_HTML = """<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>HaritVahan</title></head>
<body style="font-family:system-ui;max-width:640px;margin:60px auto"><h1>HaritVahan API is running</h1>
<p>The workbench UI has not been built. Run <code>npm --prefix apps/web install && npm --prefix apps/web run build</code>,
or use the Docker image. API docs: <a href="/api/docs">/api/docs</a>.</p></body></html>"""


def create_app(db_path: str | Path | None = None, *, seed_data: bool = True) -> Starlette:
    db = Database(db_path)
    wb = Workbench(db)
    if seed_data:
        seed(db, wb)
    routes = build_routes(wb)
    openapi_doc = build_openapi()

    async def openapi_json(request: Request) -> Response:
        return JSONResponse(openapi_doc)

    async def docs(request: Request) -> Response:
        return HTMLResponse(DOCS_HTML)

    async def docs_css(request: Request) -> Response:
        return Response(DOCS_CSS, media_type="text/css")

    async def docs_js(request: Request) -> Response:
        return Response(DOCS_JS, media_type="application/javascript")

    async def not_found_api(request: Request) -> Response:
        return JSONResponse({"error": {"code": "NOT_FOUND", "message": f"No route {request.method} {request.url.path}"}}, status_code=404)

    async def fallback(request: Request) -> Response:
        return HTMLResponse(FALLBACK_HTML)

    all_routes = routes + [
        Route("/api/v1/openapi.json", openapi_json),
        Route("/api/docs", docs),
        Route("/api/docs.css", docs_css),
        Route("/api/docs.js", docs_js),
        Route("/api/{rest:path}", not_found_api, methods=["GET", "POST", "PATCH", "PUT", "DELETE"]),
    ]
    if WEB_DIST.exists() and (WEB_DIST / "index.html").exists():
        all_routes.append(Mount("/", app=StaticFiles(directory=str(WEB_DIST), html=True), name="web"))
    else:
        all_routes.append(Route("/", fallback))

    async def server_error(request: Request, exc: Exception) -> Response:
        return JSONResponse({"error": {"code": "INTERNAL", "message": f"{type(exc).__name__}: {exc}"}}, status_code=500)

    app = Starlette(routes=all_routes,
                    middleware=[Middleware(SecurityHeadersMiddleware), Middleware(GZipMiddleware, minimum_size=1024)],
                    exception_handlers={500: server_error, Exception: server_error},
                    max_body_size=4 * 1024 * 1024)
    app.state.workbench = wb
    app.state.db = db
    return app


def _lazy_app():
    return create_app(os.environ.get("HV_DB_PATH"))


app = _lazy_app() if os.environ.get("HV_NO_AUTOAPP") != "1" else None
