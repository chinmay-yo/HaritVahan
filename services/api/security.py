"""Security middleware: response headers, optional bearer token for edit operations, read-only mode.

* HV_AUTH_TOKEN — when set, study-editing endpoints require `Authorization: Bearer <token>`.
* HV_READ_ONLY=1 — editing endpoints are disabled (public demo deployments); compute/read endpoints stay open.
Compute endpoints (calculate, Monte Carlo, compare, validation, export) only create immutable run snapshots.
"""
from __future__ import annotations

import hmac
import os

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

EDIT_PATTERNS = (
    ("POST", "/api/v1/studies"),
    ("PATCH", "/api/v1/studies/"),
    ("POST", "/api/v1/studies/{id}/versions"),
    ("POST", "/api/v1/studies/{id}/duplicate"),
    ("POST", "/api/v1/studies/{id}/archive"),
    ("POST", "/api/v1/studies/{id}/unarchive"),
    ("POST", "/api/v1/studies/{id}/ingest"),
    ("POST", "/api/v1/studies/{id}/annotations"),
    ("PATCH", "/api/v1/annotations/"),
    ("POST", "/api/v1/reference/sources"),
    ("POST", "/api/v1/studies/{id}/templates"),
    ("POST", "/api/v1/vehicles"),
    ("POST", "/api/v1/vehicles/{id}/archive"),
)


def is_edit(method: str, path: str) -> bool:
    if method == "POST" and path.rstrip("/") == "/api/v1/studies":
        return True
    parts = path.rstrip("/").split("/")
    if method == "PATCH" and (path.startswith("/api/v1/studies/") or path.startswith("/api/v1/annotations/")):
        return True
    if method == "POST" and path.startswith("/api/v1/studies/") and len(parts) >= 6:
        return parts[5] in ("versions", "duplicate", "archive", "unarchive", "ingest", "annotations", "templates")
    if method == "POST" and path.rstrip("/") == "/api/v1/reference/sources":
        return True
    # cars added in the workbench (ADR-0015); checking a card stores nothing and stays open
    if method == "POST" and path.rstrip("/") == "/api/v1/vehicles":
        return True
    if method == "POST" and path.startswith("/api/v1/vehicles/") and len(parts) == 6 and parts[5] == "archive":
        return True
    return False


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if is_edit(request.method, request.url.path):
            if os.environ.get("HV_READ_ONLY") == "1":
                return JSONResponse({"error": {"code": "READ_ONLY", "message": "This deployment is read-only; editing is disabled."}}, status_code=403)
            token = os.environ.get("HV_AUTH_TOKEN")
            if token:
                got = request.headers.get("authorization", "")
                if not (got.startswith("Bearer ") and hmac.compare_digest(got[7:], token)):
                    return JSONResponse({"error": {"code": "UNAUTHORIZED", "message": "A valid bearer token is required for editing."}},
                                        status_code=401)
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; "
            "frame-ancestors 'none'; base-uri 'self'; form-action 'self'")
        return response
