"""Minimal synchronous ASGI test client (stdlib only).

Starlette's TestClient depends on httpx, which is not part of the runtime image; this client drives the
ASGI app directly so API tests run anywhere the app runs.
"""
from __future__ import annotations

import asyncio
import json as _json
import uuid
from dataclasses import dataclass
from urllib.parse import urlencode


@dataclass
class Resp:
    status_code: int
    headers: dict
    content: bytes

    def json(self):
        return _json.loads(self.content.decode())

    @property
    def text(self) -> str:
        return self.content.decode(errors="replace")


class AsgiClient:
    def __init__(self, app, default_headers: dict | None = None):
        self.app = app
        self.default_headers = default_headers or {}

    def request(self, method: str, path: str, *, json=None, params=None, data: bytes | None = None, headers=None, files=None) -> Resp:
        hdrs = {**self.default_headers, **(headers or {})}
        body = b""
        if json is not None:
            body = _json.dumps(json).encode()
            hdrs.setdefault("content-type", "application/json")
        elif files is not None:
            boundary = uuid.uuid4().hex
            parts = []
            for name, (filename, content, ctype) in files.items():
                parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"; filename="{filename}"\r\nContent-Type: {ctype}\r\n\r\n'.encode()
                             + content + b"\r\n")
            for k, v in (data or {}).items() if isinstance(data, dict) else []:
                parts.append(f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
            body = b"".join(parts) + f"--{boundary}--\r\n".encode()
            hdrs["content-type"] = f"multipart/form-data; boundary={boundary}"
        elif data is not None:
            body = data
        query = urlencode(params or {})
        if "?" in path:
            path, q2 = path.split("?", 1)
            query = q2 + ("&" + query if query else "")
        scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method.upper(), "scheme": "http",
                 "path": path, "raw_path": path.encode(), "query_string": query.encode(), "root_path": "",
                 "headers": [(k.lower().encode(), str(v).encode()) for k, v in hdrs.items()] + [(b"content-length", str(len(body)).encode())],
                 "client": ("127.0.0.1", 12345), "server": ("testserver", 80)}
        sent = {"done": False}
        out: dict = {"status": None, "headers": {}, "body": b""}

        async def receive():
            if not sent["done"]:
                sent["done"] = True
                return {"type": "http.request", "body": body, "more_body": False}
            await asyncio.sleep(0)
            return {"type": "http.disconnect"}

        async def send(msg):
            if msg["type"] == "http.response.start":
                out["status"] = msg["status"]
                out["headers"] = {k.decode().lower(): v.decode() for k, v in msg.get("headers", [])}
            elif msg["type"] == "http.response.body":
                out["body"] += msg.get("body", b"")

        asyncio.run(self.app(scope, receive, send))
        content = out["body"]
        if out["headers"].get("content-encoding") == "gzip":
            import gzip
            content = gzip.decompress(content)
        return Resp(out["status"], out["headers"], content)

    def get(self, path, **kw):
        return self.request("GET", path, **kw)

    def post(self, path, **kw):
        return self.request("POST", path, **kw)

    def patch(self, path, **kw):
        return self.request("PATCH", path, **kw)
