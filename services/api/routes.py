"""HTTP routes. Each route is registered with metadata used to generate the OpenAPI document."""
from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Awaitable, Callable

from pydantic import BaseModel, ValidationError
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from lca_core.domain.models import SourceRecord

from . import schemas as S
from .application import BadRequest, NotFound, Workbench
from .db import ConflictError

MAX_UPLOAD_BYTES = 2 * 1024 * 1024


@dataclass
class RouteSpec:
    method: str
    path: str
    handler: Callable[[Request], Awaitable[Response]]
    summary: str
    tag: str
    request_model: type[BaseModel] | None = None
    query: tuple[tuple[str, str], ...] = ()
    response: str = "application/json"
    edit: bool = False


REGISTRY: list[RouteSpec] = []


def ok(data: Any, status: int = 200) -> JSONResponse:
    return JSONResponse(data, status_code=status)


def err(code: str, message: str, status: int, details: Any = None) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message, "details": details}}, status_code=status)


async def parse(request: Request, model: type[BaseModel]) -> BaseModel:
    raw = await request.body()
    try:
        data = json.loads(raw or b"{}")
    except json.JSONDecodeError as exc:
        raise BadRequest(f"Malformed JSON: {exc}") from exc
    try:
        return model.model_validate(data)
    except ValidationError as exc:
        raise BadRequest("Request validation failed", [{"loc": ".".join(str(x) for x in e["loc"]), "msg": e["msg"]} for e in exc.errors()]) from exc


def build_routes(wb: Workbench) -> list[Route]:
    REGISTRY.clear()

    def reg(method: str, path: str, summary: str, tag: str, request_model=None, query=(), response="application/json", edit=False):
        def deco(fn):
            async def endpoint(request: Request) -> Response:
                try:
                    return await fn(request)
                except NotFound as exc:
                    return err("NOT_FOUND", str(exc), 404)
                except BadRequest as exc:
                    return err("BAD_REQUEST", str(exc), 400, exc.details)
                except ConflictError as exc:
                    return err("CONFLICT", str(exc), 409)
            REGISTRY.append(RouteSpec(method, path, endpoint, summary, tag, request_model, tuple(query), response, edit))
            return endpoint
        return deco

    qp = lambda r, k, d=None: r.query_params.get(k, d)  # noqa: E731

    # ---------------------------------------------------------------- meta & reference
    @reg("GET", "/api/v1/health", "Liveness and version check", "meta")
    async def health(r):
        return ok({"status": "ok", "engine_version": wb.meta()["engine_version"]})

    @reg("GET", "/api/v1/meta", "Product, engine, method and reference-data versions", "meta")
    async def meta(r):
        return ok(wb.meta())

    @reg("GET", "/api/v1/reference/sources", "Source register (incl. user-added sources)", "reference")
    async def sources(r):
        return ok({"sources": wb.sources()})

    @reg("GET", "/api/v1/reference/sources/{source_id}", "One source with usage across studies and factors", "reference")
    async def source(r):
        return ok(wb.source(r.path_params["source_id"]))

    @reg("POST", "/api/v1/reference/sources", "Register a new source (starts PENDING_APPROVAL)", "reference", SourceRecord, edit=True)
    async def add_source(r):
        body = await r.body()
        try:
            data = json.loads(body or b"{}")
        except json.JSONDecodeError as exc:
            raise BadRequest(f"Malformed JSON: {exc}") from exc
        return ok(wb.add_source(data), 201)

    @reg("GET", "/api/v1/reference/factors", "Emission-factor library", "reference")
    async def factors(r):
        return ok({"factors": wb.factors()})

    @reg("GET", "/api/v1/reference/factors/{factor_id}", "One emission factor with pedigree description", "reference")
    async def factor(r):
        return ok(wb.factor(r.path_params["factor_id"]))

    @reg("GET", "/api/v1/reference/electricity", "CEA editions, T&D options, non-CO2/upstream treatment", "reference")
    async def electricity(r):
        return ok(wb.electricity())

    @reg("GET", "/api/v1/reference/benchmarks", "Benchmarks and plausibility corridors", "reference")
    async def benchmarks(r):
        return ok({"benchmarks": wb.benchmarks()})

    @reg("GET", "/api/v1/reference/templates", "Scenario templates (reference + saved)", "reference")
    async def templates(r):
        return ok({"templates": wb.templates()})

    @reg("GET", "/api/v1/reference/pedigree", "Pedigree matrix definition and variance table", "reference")
    async def pedigree(r):
        return ok(wb.pedigree())

    @reg("GET", "/api/v1/reference/provenance-classes", "Provenance class definitions", "reference")
    async def prov(r):
        return ok({"classes": wb.provenance_classes()})

    @reg("GET", "/api/v1/reference/import-schema", "CSV/JSON inventory import schema", "reference")
    async def import_schema(r):
        from lca_core.inventory import IMPORT_COLUMNS
        from lca_core.reference import data_dir
        return ok({"columns": IMPORT_COLUMNS, "template_csv": (data_dir() / "schemas" / "inventory_import_template.csv").read_text(),
                   "json_format": "A list of Exchange objects (contract v1) or {\"exchanges\": [...]}"})

    @reg("GET", "/api/v1/search", "Global search across studies, exchanges, scenarios, sources, factors, benchmarks", "meta",
         query=(("q", "search text (≥2 characters)"),))
    async def search(r):
        return ok(wb.search(qp(r, "q", "")))

    # ---------------------------------------------------------------- studies
    @reg("GET", "/api/v1/studies", "List studies", "studies", query=(("include_archived", "true|false"),))
    async def list_studies(r):
        return ok({"studies": wb.list_studies(qp(r, "include_archived") == "true")})

    @reg("POST", "/api/v1/studies", "Create a study from a base product system and scenario templates", "studies", S.CreateStudyRequest, edit=True)
    async def create_study(r):
        b = await parse(r, S.CreateStudyRequest)
        return ok(wb.create_study(b.model_dump()), 201)

    @reg("GET", "/api/v1/studies/{study_id}", "Study summary with version history", "studies")
    async def get_study(r):
        return ok(wb.get_study(r.path_params["study_id"]))

    @reg("PATCH", "/api/v1/studies/{study_id}", "Update study title, description or review status", "studies", S.UpdateStudyRequest, edit=True)
    async def update_study(r):
        b = await parse(r, S.UpdateStudyRequest)
        return ok(wb.update_study(r.path_params["study_id"], b.model_dump(exclude_none=True)))

    @reg("POST", "/api/v1/studies/{study_id}/duplicate", "Duplicate a study (new study, version 1)", "studies", S.DuplicateRequest, edit=True)
    async def duplicate(r):
        b = await parse(r, S.DuplicateRequest)
        return ok(wb.duplicate(r.path_params["study_id"], b.title), 201)

    @reg("POST", "/api/v1/studies/{study_id}/archive", "Archive a study", "studies", edit=True)
    async def archive(r):
        return ok(wb.set_archived(r.path_params["study_id"], True))

    @reg("POST", "/api/v1/studies/{study_id}/unarchive", "Restore an archived study", "studies", edit=True)
    async def unarchive(r):
        return ok(wb.set_archived(r.path_params["study_id"], False))

    @reg("GET", "/api/v1/studies/{study_id}/versions", "Immutable version history", "studies")
    async def versions(r):
        return ok({"versions": wb.db.versions(r.path_params["study_id"])})

    @reg("GET", "/api/v1/studies/{study_id}/versions/{version_id}", "One immutable version payload", "studies")
    async def version(r):
        _, v, _, _ = wb.load(r.path_params["study_id"], r.path_params["version_id"])
        return ok(v)

    @reg("GET", "/api/v1/studies/{study_id}/versions/{version_id}/diff", "Changes between two versions", "studies",
         query=(("against", "version id to compare against"),))
    async def version_diff(r):
        against = qp(r, "against")
        if not against:
            raise BadRequest("Query parameter 'against' is required")
        return ok(wb.version_diff(r.path_params["study_id"], r.path_params["version_id"], against))

    @reg("POST", "/api/v1/studies/{study_id}/versions", "Create a new version by applying edit operations (copy-on-write)", "studies",
         S.NewVersionRequest, edit=True)
    async def new_version(r):
        b = await parse(r, S.NewVersionRequest)
        return ok(wb.new_version(r.path_params["study_id"], b.base_version_id, b.ops, b.note), 201)

    # ---------------------------------------------------------------- inventory & scenarios
    @reg("GET", "/api/v1/studies/{study_id}/inventory", "Inventory table (search, filter, sort, paginate)", "inventory",
         query=(("version_id", ""), ("scenario_id", ""), ("q", ""), ("stage", ""), ("provenance", ""), ("status", ""), ("scope", ""),
                ("sort", "value|share|quantity|flow_name|..."), ("order", "asc|desc"), ("page", "1-based"), ("page_size", "≤500")))
    async def inventory(r):
        return ok(wb.inventory(r.path_params["study_id"], qp(r, "version_id"), qp(r, "scenario_id"), qp(r, "q"), qp(r, "stage"),
                               qp(r, "provenance"), qp(r, "status"), qp(r, "scope"), qp(r, "sort", "value"), qp(r, "order", "desc"),
                               int(qp(r, "page", "1")), int(qp(r, "page_size", "100"))))

    @reg("GET", "/api/v1/studies/{study_id}/exchanges/{exchange_id}", "Exchange evidence drill-down", "inventory",
         query=(("version_id", ""), ("scenario_id", "")))
    async def exchange(r):
        return ok(wb.exchange_detail(r.path_params["study_id"], r.path_params["exchange_id"], qp(r, "version_id"), qp(r, "scenario_id")))

    @reg("GET", "/api/v1/studies/{study_id}/scenarios", "Scenario set, templates and electricity options", "scenarios", query=(("version_id", ""),))
    async def scenarios(r):
        return ok(wb.scenarios(r.path_params["study_id"], qp(r, "version_id")))

    @reg("GET", "/api/v1/studies/{study_id}/scenarios/{scenario_id}/resolved", "Resolved parameters and changes vs baseline", "scenarios",
         query=(("version_id", ""),))
    async def resolved(r):
        return ok(wb.resolved_scenario(r.path_params["study_id"], r.path_params["scenario_id"], qp(r, "version_id")))

    @reg("POST", "/api/v1/studies/{study_id}/templates", "Save a scenario as a reusable template", "scenarios", S.SaveTemplateRequest, edit=True)
    async def save_template(r):
        b = await parse(r, S.SaveTemplateRequest)
        return ok(wb.save_template(r.path_params["study_id"], b.scenario_id, b.name), 201)

    # ---------------------------------------------------------------- calculation
    @reg("POST", "/api/v1/studies/{study_id}/calculate", "Deterministic cradle-to-gate GWP100 (immutable run snapshot)", "results", S.CalculateRequest)
    async def calc(r):
        b = await parse(r, S.CalculateRequest)
        return ok(wb.calculate(r.path_params["study_id"], b.scenario_id, b.version_id))

    @reg("GET", "/api/v1/studies/{study_id}/runs", "Run history", "results", query=(("kind", ""), ("scenario_id", "")))
    async def runs(r):
        return ok({"runs": wb.list_runs(r.path_params["study_id"], qp(r, "kind"), qp(r, "scenario_id"))})

    @reg("GET", "/api/v1/runs/{run_id}", "One immutable run snapshot", "results")
    async def run(r):
        return ok(wb.get_run(r.path_params["run_id"]))

    @reg("POST", "/api/v1/studies/{study_id}/compare", "Compare two scenarios (blocked if not comparable)", "results", S.CompareRequest)
    async def compare(r):
        b = await parse(r, S.CompareRequest)
        return ok(wb.compare(r.path_params["study_id"], b.scenario_a, b.scenario_b, b.version_id))

    @reg("POST", "/api/v1/compare/runs", "Compare any two runs (cross-study; FU/boundary checks enforced)", "results", S.CompareRunsRequest)
    async def compare_runs(r):
        b = await parse(r, S.CompareRunsRequest)
        return ok(wb.compare_runs(b.run_a, b.run_b))

    @reg("POST", "/api/v1/studies/{study_id}/spread", "Between-scenario spread (deterministic totals of named scenarios)", "results", S.SpreadRequest)
    async def spread(r):
        b = await parse(r, S.SpreadRequest)
        return ok(wb.spread(r.path_params["study_id"], b.version_id, b.scenario_ids))

    @reg("GET", "/api/v1/studies/{study_id}/supply-chain", "Supply-chain network: nodes, links and the embodied CO2e each link carries",
         "results", query=(("scenario_id", ""), ("version_id", "")))
    async def supply_chain(r):
        return ok(wb.supply_chain(r.path_params["study_id"], qp(r, "version_id"), qp(r, "scenario_id")))

    @reg("POST", "/api/v1/studies/{study_id}/montecarlo", "Start a fixed-seed Monte Carlo job", "uncertainty", S.MonteCarloRequest)
    async def mc(r):
        b = await parse(r, S.MonteCarloRequest)
        return ok(wb.start_monte_carlo(r.path_params["study_id"], b.scenario_id, b.runs, b.seed, b.version_id), 202)

    @reg("GET", "/api/v1/jobs/{job_id}", "Job status and result", "uncertainty")
    async def job(r):
        return ok(wb.job(r.path_params["job_id"]))

    # ---------------------------------------------------------------- validation
    @reg("GET", "/api/v1/studies/{study_id}/validation", "Run all validation checks for a scenario", "validation",
         query=(("scenario_id", ""), ("version_id", "")))
    async def validation(r):
        return ok(wb.validation(r.path_params["study_id"], qp(r, "scenario_id"), qp(r, "version_id")))

    @reg("POST", "/api/v1/studies/{study_id}/benchmarks/{benchmark_id}/reproduce", "Reproduce a published benchmark with matched scope", "validation",
         S.ReproduceRequest)
    async def reproduce(r):
        b = await parse(r, S.ReproduceRequest)
        return ok(wb.reproduce(r.path_params["study_id"], r.path_params["benchmark_id"], b.scenario_id, b.version_id))

    # ---------------------------------------------------------------- export & narrative
    @reg("GET", "/api/v1/studies/{study_id}/export", "Export a reproducible package", "export",
         query=(("scenario_id", ""), ("format", "json|csv|xlsx|html|pdf|zip"), ("version_id", ""), ("mc_run_id", "")),
         response="application/octet-stream")
    async def export(r):
        data, ctype, fname = wb.export(r.path_params["study_id"], qp(r, "scenario_id"), qp(r, "format", "json"), qp(r, "version_id"),
                                       qp(r, "mc_run_id"))
        disp = "inline" if qp(r, "inline") == "1" and ctype.startswith(("text/html", "application/pdf")) else "attachment"
        return Response(data, media_type=ctype, headers={"Content-Disposition": f'{disp}; filename="{fname}"'})

    @reg("GET", "/api/v1/studies/{study_id}/narrative", "Deterministic, citation-grounded evidence narrative", "export",
         query=(("scenario_id", ""), ("version_id", "")))
    async def narrative(r):
        return ok(wb.narrative(r.path_params["study_id"], qp(r, "scenario_id"), qp(r, "version_id")))

    # ---------------------------------------------------------------- ingestion
    @reg("POST", "/api/v1/studies/{study_id}/ingest", "Upload a CSV/JSON inventory (raw snapshot kept; promoted only if fully valid)", "ingestion",
         query=(("mode", "append|replace"), ("base_version_id", "")), edit=True)
    async def ingest(r):
        ctype = r.headers.get("content-type", "")
        if not ctype.startswith("multipart/form-data"):
            raise BadRequest("Use multipart/form-data with a 'file' field")
        form = await r.form(max_files=1, max_fields=10)
        f = form.get("file")
        if f is None or not hasattr(f, "read"):
            raise BadRequest("Missing 'file' field")
        data = await f.read()
        if len(data) > MAX_UPLOAD_BYTES:
            raise BadRequest(f"File exceeds {MAX_UPLOAD_BYTES // 1024} KiB")
        name = (f.filename or "upload").replace("/", "_").replace("\\", "_")[:120]
        mode = form.get("mode") or qp(r, "mode", "append")
        base = form.get("base_version_id") or qp(r, "base_version_id")
        return ok(wb.ingest(r.path_params["study_id"], name, getattr(f, "content_type", None), data, str(mode), base), 201)

    @reg("POST", "/api/v1/ingest/validate", "Check a CSV/JSON inventory file without storing it or changing any study", "ingestion",
         query=(("mode", "append|replace"), ("base_product_system_id", "")))
    async def ingest_validate(r):
        ctype = r.headers.get("content-type", "")
        if not ctype.startswith("multipart/form-data"):
            raise BadRequest("Use multipart/form-data with a 'file' field")
        form = await r.form(max_files=1, max_fields=10)
        f = form.get("file")
        if f is None or not hasattr(f, "read"):
            raise BadRequest("Missing 'file' field")
        data = await f.read()
        if len(data) > MAX_UPLOAD_BYTES:
            raise BadRequest(f"File exceeds {MAX_UPLOAD_BYTES // 1024} KiB")
        name = (f.filename or "upload").replace("/", "_").replace("\\", "_")[:120]
        mode = form.get("mode") or qp(r, "mode", "replace")
        base = form.get("base_product_system_id") or qp(r, "base_product_system_id")
        return ok(wb.validate_inventory_file(name, data, base, str(mode)))

    @reg("GET", "/api/v1/studies/{study_id}/ingestions", "Ingestion history with reports", "ingestion")
    async def ingestions(r):
        return ok({"ingestions": wb.ingestions(r.path_params["study_id"])})

    # ---------------------------------------------------------------- cars module (ADR-0014)
    car_q = (("grid", "today|decarbonising|solar"), ("lifetime_km", "50000-400000, default 150000"))

    @reg("GET", "/api/v1/vehicles", "Popular cars: selection, specifications and the provenance of every input", "vehicles")
    async def vehicles(r):
        return ok(wb.vehicles())

    @reg("GET", "/api/v1/vehicles/compare", "Lifetime g CO2e/km for every car by phase, with Monte Carlo ranges, break-even and recyclability",
         "vehicles", query=car_q + (("runs", "1000-20000, default 10000"), ("seed", "integer")))
    async def vehicles_compare(r):
        return ok(wb.vehicles_compare(qp(r, "grid"), qp(r, "lifetime_km"), qp(r, "runs"), qp(r, "seed")))

    async def _card(r):
        try:
            body = json.loads((await r.body()) or b"{}")
        except json.JSONDecodeError as exc:
            raise BadRequest(f"Malformed JSON: {exc}") from exc
        return body

    @reg("GET", "/api/v1/vehicles/card-template", "What a car card asks for, per powertrain, with a blank card to fill in", "vehicles")
    async def vehicle_card_template(r):
        return ok(wb.vehicle_card_template())

    @reg("POST", "/api/v1/vehicles/check", "Check a car card and preview its result without storing anything", "vehicles",
         S.VehicleCardRequest, query=car_q)
    async def vehicle_check(r):
        return ok(wb.vehicle_check(await _card(r), qp(r, "grid"), qp(r, "lifetime_km")))

    @reg("POST", "/api/v1/vehicles", "Add a car to the comparison from a car card; its new sources start PENDING_APPROVAL", "vehicles",
         S.VehicleCardRequest, edit=True)
    async def vehicle_add(r):
        return ok(wb.vehicle_add(await _card(r)), 201)

    @reg("GET", "/api/v1/vehicles/{vehicle_id}", "One car: components, materials, use phase, end of life and sources", "vehicles", query=car_q)
    async def vehicle_detail(r):
        return ok(wb.vehicle_detail(r.path_params["vehicle_id"], qp(r, "grid"), qp(r, "lifetime_km")))

    @reg("GET", "/api/v1/vehicles/{vehicle_id}/card", "An added car's card, entry, values and new sources, to reuse or to move into the curated list",
         "vehicles")
    async def vehicle_card(r):
        return ok(wb.vehicle_card(r.path_params["vehicle_id"]))

    @reg("POST", "/api/v1/vehicles/{vehicle_id}/archive", "Remove a car that was added in the workbench (the audit log keeps it)", "vehicles",
         edit=True)
    async def vehicle_archive(r):
        return ok(wb.vehicle_archive(r.path_params["vehicle_id"]), 201)

    @reg("GET", "/api/v1/vehicles/{vehicle_id}/network", "One car's component network: what each part adds to the lifetime total",
         "vehicles", query=car_q)
    async def vehicle_network(r):
        return ok(wb.vehicle_network(r.path_params["vehicle_id"], qp(r, "grid"), qp(r, "lifetime_km")))

    # ---------------------------------------------------------------- annotations & audit
    @reg("GET", "/api/v1/studies/{study_id}/annotations", "Reviewer annotations", "review")
    async def annotations(r):
        return ok({"annotations": wb.annotations(r.path_params["study_id"])})

    @reg("POST", "/api/v1/studies/{study_id}/annotations", "Add a reviewer annotation", "review", S.AnnotationRequest, edit=True)
    async def add_annotation(r):
        b = await parse(r, S.AnnotationRequest)
        return ok(wb.add_annotation(r.path_params["study_id"], b.model_dump()), 201)

    @reg("PATCH", "/api/v1/annotations/{annotation_id}", "Resolve or reopen an annotation", "review", S.AnnotationStatusRequest, edit=True)
    async def set_annotation(r):
        b = await parse(r, S.AnnotationStatusRequest)
        return ok(wb.set_annotation(r.path_params["annotation_id"], b.status, b.actor))

    @reg("GET", "/api/v1/studies/{study_id}/audit", "Append-only audit log for a study", "review")
    async def audit(r):
        return ok({"events": wb.db.audit_events(r.path_params["study_id"])})

    return [Route(s.path, s.handler, methods=[s.method]) for s in REGISTRY]
