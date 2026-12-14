"""OpenAPI 3.1 document generated from the route registry and Pydantic/JSON-Schema contracts."""
from __future__ import annotations

import json
import re
from pathlib import Path

from lca_core import ENGINE_VERSION

from . import API_VERSION
from .routes import REGISTRY

CONTRACTS = Path(__file__).resolve().parents[2] / "packages" / "contracts" / "schemas"


def _component_schemas() -> dict:
    out = {}
    if CONTRACTS.exists():
        for p in sorted(CONTRACTS.glob("*.schema.json")):
            name = p.name.replace(".schema.json", "")
            out[name] = json.loads(p.read_text())
    return out


RESPONSE_REFS = {
    ("POST", "/api/v1/studies/{study_id}/calculate"): "RunEnvelope",
    ("GET", "/api/v1/runs/{run_id}"): "RunEnvelope",
    ("GET", "/api/v1/studies/{study_id}/validation"): "ValidationReport",
    ("POST", "/api/v1/studies/{study_id}/compare"): "Comparison",
    ("GET", "/api/v1/jobs/{job_id}"): "Job",
    ("POST", "/api/v1/studies/{study_id}/montecarlo"): "Job",
    ("POST", "/api/v1/studies/{study_id}/ingest"): "IngestionResult",
    ("GET", "/api/v1/studies/{study_id}/supply-chain"): "SupplyChain",
    ("POST", "/api/v1/ingest/validate"): "InventoryValidation",
    ("GET", "/api/v1/vehicles"): "VehicleCatalog",
    ("GET", "/api/v1/vehicles/compare"): "VehicleComparison",
    ("GET", "/api/v1/vehicles/{vehicle_id}"): "VehicleDetail",
    ("GET", "/api/v1/vehicles/{vehicle_id}/network"): "VehicleNetwork",
    ("GET", "/api/v1/vehicles/card-template"): "VehicleCardTemplate",
    ("POST", "/api/v1/vehicles/check"): "VehicleCardCheck",
    ("GET", "/api/v1/vehicles/{vehicle_id}/card"): "VehicleCardExport",
}


def build_openapi() -> dict:
    paths: dict = {}
    components = {"schemas": _component_schemas(),
                  "securitySchemes": {"bearer": {"type": "http", "scheme": "bearer",
                                                 "description": "Required for editing endpoints only when HV_AUTH_TOKEN is set."}}}
    for spec in REGISTRY:
        op: dict = {"summary": spec.summary, "tags": [spec.tag], "operationId": re.sub(r"[^A-Za-z0-9]+", "_", f"{spec.method}_{spec.path}").strip("_")}
        params = [{"name": n, "in": "path", "required": True, "schema": {"type": "string"}} for n in re.findall(r"{(\w+)}", spec.path)]
        params += [{"name": n, "in": "query", "required": False, "description": d, "schema": {"type": "string"}} for n, d in spec.query]
        if params:
            op["parameters"] = params
        if spec.request_model is not None:
            name = spec.request_model.__name__
            components["schemas"].setdefault(name, spec.request_model.model_json_schema(ref_template="#/components/schemas/{model}"))
            op["requestBody"] = {"required": True, "content": {"application/json": {"schema": {"$ref": f"#/components/schemas/{name}"}}}}
        if spec.path.endswith("/ingest"):
            op["requestBody"] = {"required": True, "content": {"multipart/form-data": {"schema": {
                "type": "object", "properties": {"file": {"type": "string", "format": "binary"}, "mode": {"type": "string", "enum": ["append", "replace"]},
                                                 "base_version_id": {"type": "string"}}, "required": ["file"]}}}}
        ref = RESPONSE_REFS.get((spec.method, spec.path))
        content_schema = {"$ref": f"#/components/schemas/{ref}"} if ref and ref in components["schemas"] else {"type": "object"}
        op["responses"] = {"200" if spec.method == "GET" else ("201" if spec.edit else "200"): {
            "description": "OK", "content": {spec.response: {"schema": content_schema if spec.response == "application/json" else {"type": "string", "format": "binary"}}}},
            "400": {"description": "Validation error"}, "404": {"description": "Not found"}}
        if spec.edit:
            op["security"] = [{"bearer": []}, {}]
            op["responses"]["401"] = {"description": "Bearer token required (when HV_AUTH_TOKEN is set)"}
            op["responses"]["403"] = {"description": "Read-only deployment"}
        paths.setdefault(spec.path, {})[spec.method.lower()] = op
    return {"openapi": "3.1.0",
            "info": {"title": "HaritVahan LCA Workbench API", "version": API_VERSION,
                     "description": f"India-adjusted, auditable battery & electric-powertrain LCA. Engine {ENGINE_VERSION}. "
                                    "Every result is an immutable snapshot with an input hash; contributions reconcile to the headline."},
            "servers": [{"url": "/"}], "paths": paths, "components": components}


DOCS_HTML = """<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>HaritVahan API</title>
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/api/docs.css"></head>
<body><header><h1>HaritVahan LCA Workbench API</h1><p>OpenAPI 3.1 — <a href="/api/v1/openapi.json">openapi.json</a></p></header>
<main id="ops">Loading…</main><script src="/api/docs.js"></script></body></html>"""

DOCS_CSS = """body{font-family:system-ui,sans-serif;margin:0;color:#0f172a;background:#f8fafc}header{background:#12322d;color:#e7f5ef;padding:16px 24px}
header a{color:#9ae6c8}main{max-width:1000px;margin:16px auto;padding:0 16px}section{background:#fff;border:1px solid #cbd5e1;border-radius:6px;margin:10px 0;padding:10px 14px}
h2{font-size:14px;text-transform:uppercase;letter-spacing:.06em;color:#475569;margin:22px 0 6px}.m{display:inline-block;min-width:56px;font-weight:700;font-family:ui-monospace,monospace}
.GET{color:#0f766e}.POST{color:#1d4ed8}.PATCH{color:#b45309}code{font-family:ui-monospace,monospace}small{color:#475569}"""

DOCS_JS = """fetch('/api/v1/openapi.json').then(r=>r.json()).then(spec=>{const byTag={};for(const [p,ops] of Object.entries(spec.paths)){for(const [m,op] of Object.entries(ops)){(byTag[op.tags[0]]=byTag[op.tags[0]]||[]).push([m.toUpperCase(),p,op]);}}
const el=document.getElementById('ops');el.textContent='';for(const [tag,items] of Object.entries(byTag)){const h=document.createElement('h2');h.textContent=tag;el.appendChild(h);
for(const [m,p,op] of items){const s=document.createElement('section');const t=document.createElement('div');const b=document.createElement('span');b.className='m '+m;b.textContent=m;
const c=document.createElement('code');c.textContent=p;t.append(b,c);const d=document.createElement('small');d.textContent=' — '+op.summary+(op.security?' (editing)':'');t.appendChild(d);s.appendChild(t);
if(op.parameters){const q=document.createElement('small');q.textContent='params: '+op.parameters.map(x=>x.name+'('+x.in+')').join(', ');s.appendChild(document.createElement('br'));s.appendChild(q);}
if(op.requestBody){const q=document.createElement('small');q.textContent=' body: '+Object.keys(op.requestBody.content).join(', ');s.appendChild(document.createElement('br'));s.appendChild(q);}el.appendChild(s);}}});"""
