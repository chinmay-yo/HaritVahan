"""Application services: orchestrate lca_core functions over persisted studies. No domain maths here."""
from __future__ import annotations

import concurrent.futures as cf
import functools
import json
import math
import os
import re
from typing import Any

from lca_core import ENGINE_VERSION, METHOD_ID, PEDIGREE_VERSION, SCHEMA_VERSION, reference
from lca_core.calculation import calculate
from lca_core.domain.enums import STAGE_LABELS, Stage
from lca_core.domain.models import ProductSystem, Scenario, SourceRecord
from lca_core.hashing import sha256_bytes
from lca_core.inventory import parse_inventory_file
from lca_core.provenance.pedigree import BASIC_VARIANCE, CRITERIA, PEDIGREE_TABLE, describe
from lca_core.provenance.rules import PROVENANCE_DEFINITIONS
from lca_core.reporting import build_narrative, build_package, build_supply_chain, export_csv_bundle, export_html, export_pdf, export_xlsx, export_zip
from lca_core.scenarios import diff_resolved, resolve
from lca_core.scenarios.electricity import list_options
from lca_core.study import PatchError, apply_patch, content_hash, validate_payload
from lca_core.uncertainty import DEFAULT_RUNS, DEFAULT_SEED, run_monte_carlo
from lca_core.validation import comparability, reproduce_benchmark, run_validation
from lca_core import vehicles as cars
from lca_core.vehicles import drafts as car_cards
from lca_core.vehicles.data import VehicleDataError
from lca_core.vehicles.network import indian_grouping

from .db import ConflictError, Database


class NotFound(LookupError):
    pass


class BadRequest(ValueError):
    def __init__(self, message: str, details: Any = None):
        super().__init__(message)
        self.details = details


_EXECUTOR = cf.ThreadPoolExecutor(max_workers=2, thread_name_prefix="hv-job")


class Workbench:
    def __init__(self, db: Database):
        self.db = db

    # ------------------------------------------------------------------ meta / reference
    def meta(self) -> dict:
        return {"product": "HaritVahan — India-adjusted battery & electric-powertrain LCA workbench", "api_version": SCHEMA_VERSION,
                "engine_version": ENGINE_VERSION, "method_id": METHOD_ID, "pedigree_version": PEDIGREE_VERSION,
                "factor_library_version": reference.factor_library_version(), "electricity_model_version": reference.electricity()["model_version"],
                "source_register": reference.source_register_meta(), "defaults": {"monte_carlo_runs": DEFAULT_RUNS, "monte_carlo_seed": DEFAULT_SEED},
                "stages": [{"key": s.value, "label": STAGE_LABELS[s], "core": s in (Stage.RAW_MATERIAL_EXTRACTION, Stage.MATERIAL_PROCESSING,
                                                                                      Stage.CELL_COMPONENT_MANUFACTURE, Stage.PACK_POWERTRAIN_ASSEMBLY,
                                                                                      Stage.INBOUND_LOGISTICS)} for s in Stage],
                "read_only": os.environ.get("HV_READ_ONLY") == "1",
                "data_integrity_statement": "Blended framework: not a wholly Indian-primary database; no result is presented as verified for a specific commercial vehicle."}

    def sources(self) -> list[dict]:
        out = [s.model_dump(mode="json") | {"origin": "REGISTER"} for s in reference.sources().values()]
        out += [s | {"origin": "USER"} for s in self.db.user_sources()]
        return out

    def source(self, source_id: str) -> dict:
        reg = reference.sources()
        if source_id in reg:
            rec = reg[source_id].model_dump(mode="json") | {"origin": "REGISTER"}
        else:
            rec = next((s | {"origin": "USER"} for s in self.db.user_sources() if s["source_id"] == source_id), None)
            if rec is None:
                raise NotFound(f"Source '{source_id}' not found")
        usage = []
        for st in self.db.studies(include_archived=True):
            v = self.db.version(st["current_version_id"])
            for e in v["payload"]["product_system"]["exchanges"]:
                if source_id in e.get("source_ids", []):
                    usage.append({"study_id": st["study_id"], "study_title": st["title"], "exchange_id": e["exchange_id"], "flow_name": e["flow_name"]})
        factors = [f.factor_id for f in reference.factors().values() if source_id in f.source_ids or any(source_id in c.source_ids for c in f.components)]
        rec["usage"] = usage
        rec["factors"] = factors
        return rec

    def add_source(self, record: dict) -> dict:
        if record.get("source_id") in reference.sources() or any(s["source_id"] == record.get("source_id") for s in self.db.user_sources()):
            raise ConflictError(f"Source '{record.get('source_id')}' already exists")
        record.setdefault("status", "PENDING_APPROVAL")
        try:
            rec = SourceRecord.model_validate(record)
        except Exception as exc:
            raise BadRequest("Invalid source record", str(exc)) from exc
        self.db.add_user_source(rec.source_id, rec.model_dump(mode="json"))
        return rec.model_dump(mode="json") | {"origin": "USER",
                                               "note": "User sources start as PENDING_APPROVAL; a public URL is not proof of API access or redistribution rights."}

    def factors(self) -> list[dict]:
        return [f.model_dump(mode="json") for f in reference.factors().values()]

    def factor(self, factor_id: str) -> dict:
        f = reference.factors().get(factor_id)
        if not f:
            raise NotFound(f"Factor '{factor_id}' not found")
        d = f.model_dump(mode="json")
        if f.pedigree:
            d["pedigree_description"] = describe(f.pedigree, BASIC_VARIANCE["FACTOR"])
        return d

    def electricity(self) -> dict:
        return list_options() | {"parameters": reference.electricity()["parameters"], "model_version": reference.electricity()["model_version"]}

    def templates(self) -> list[dict]:
        return reference.scenario_templates() + [t | {"origin": "USER"} for t in self.db.user_templates()]

    def pedigree(self) -> dict:
        return {"version": PEDIGREE_VERSION, "variance_table": PEDIGREE_TABLE, "basic_variance": BASIC_VARIANCE, "criteria": CRITERIA,
                "formula": "sigma_ln^2 = basic_variance + Σ V(indicator, score); GSD = exp(sigma_ln); 95% ≈ [median/GSD², median×GSD²]",
                "source_id": "SRC-WEIDEMA-2013-PEDIGREE",
                "provenance_rule": "For India-located processes the provenance class sets the default geographical score (IP→1, IA→2, GP→4/5)."}

    def provenance_classes(self) -> list[dict]:
        return [{"key": k.value, **v} for k, v in PROVENANCE_DEFINITIONS.items()]

    # ------------------------------------------------------------------ studies
    def _study_or_404(self, sid: str) -> dict:
        st = self.db.study(sid)
        if not st:
            raise NotFound(f"Study '{sid}' not found")
        return st

    def load(self, sid: str, vid: str | None = None) -> tuple[dict, dict, ProductSystem, list[Scenario]]:
        st = self._study_or_404(sid)
        vid = vid or st["current_version_id"]
        v = self.db.version(vid)
        if not v or v["study_id"] != sid:
            raise NotFound(f"Version '{vid}' not found for study '{sid}'")
        ps, scs = validate_payload(v["payload"])
        return st, v, ps, scs

    def scenario(self, scs: list[Scenario], scid: str | None, baseline_id: str) -> Scenario:
        scid = scid or baseline_id
        for s in scs:
            if s.scenario_id == scid:
                return s
        raise NotFound(f"Scenario '{scid}' not found")

    def study_summary(self, st: dict) -> dict:
        v = self.db.version(st["current_version_id"])
        p = v["payload"]
        ps = p["product_system"]
        last = self.db.runs(st["study_id"], kind="DETERMINISTIC", scenario_id=p["baseline_scenario_id"], limit=1)
        return {**{k: st[k] for k in ("study_id", "title", "description", "product_system_type", "geography", "reference_year", "method_id",
                                       "status", "created_at", "updated_at", "current_version_id")},
                "archived": bool(st["archived"]), "synthetic": bool(st["synthetic"]), "version_no": v["version_no"],
                "content_hash": v["content_hash"], "product_system": {"id": ps["product_system_id"], "name": ps["name"], "type": ps["type"],
                                                                     "chemistry": ps.get("chemistry"), "functional_unit": ps["functional_unit"],
                                                                     "boundary": ps["boundary"]},
                "n_exchanges": len(ps["exchanges"]), "n_scenarios": len(p["scenarios"]), "baseline_scenario_id": p["baseline_scenario_id"],
                "scenarios": [{"scenario_id": s["scenario_id"], "name": s["name"], "kind": s["kind"]} for s in p["scenarios"]],
                "last_baseline_total": last[0]["headline"] if last else None,
                "modified_since_seed": bool(st["seed_hash"]) and st["seed_hash"] != v["content_hash"]}

    def list_studies(self, include_archived: bool = False) -> list[dict]:
        return [self.study_summary(s) for s in self.db.studies(include_archived)]

    def get_study(self, sid: str) -> dict:
        st = self._study_or_404(sid)
        return self.study_summary(st) | {"versions": self.db.versions(sid)}

    def create_study(self, body: dict) -> dict:
        base = body.get("base_product_system_id") or "PS-LFP-E2W3W-PACK"
        if base not in reference.CASE_STUDY_FILES:
            raise BadRequest(f"Unknown base product system '{base}'")
        ps_raw = reference.case_study_raw(base)
        tids = body.get("template_ids") or ["TPL-BASELINE", "TPL-DOMESTIC-CELLS"]
        from lca_core.study import seed_payload
        try:
            payload = seed_payload(ps_raw, tids)
        except Exception as exc:
            raise BadRequest(str(exc)) from exc
        sid, vid = self.db.create_study(study_id=None, title=body["title"], description=body.get("description", ""),
                                        product_system_type=ps_raw["type"], geography=body.get("geography", "IN"),
                                        reference_year=int(body.get("reference_year", 2026)), method_id=METHOD_ID,
                                        synthetic=bool(ps_raw.get("synthetic")), payload=payload, content_hash=content_hash(payload),
                                        note=f"Created from {base} with templates {tids}")
        return self.get_study(sid)

    def update_study(self, sid: str, body: dict) -> dict:
        self._study_or_404(sid)
        if "status" in body and body["status"] not in ("DRAFT", "IN_REVIEW", "FINAL"):
            raise BadRequest("status must be DRAFT, IN_REVIEW or FINAL")
        self.db.update_study_meta(sid, body)
        return self.get_study(sid)

    def duplicate(self, sid: str, title: str | None) -> dict:
        st, v, ps, scs = self.load(sid)
        payload = v["payload"]
        nsid, _ = self.db.create_study(study_id=None, title=title or f"{st['title']} (copy)", description=st["description"] or "",
                                       product_system_type=st["product_system_type"], geography=st["geography"], reference_year=st["reference_year"],
                                       method_id=st["method_id"], synthetic=bool(st["synthetic"]), payload=payload, content_hash=content_hash(payload),
                                       note=f"Duplicated from {sid} version {v['version_no']}")
        self.db.audit("DUPLICATE", "study", sid, {"new_study_id": nsid})
        return self.get_study(nsid)

    def set_archived(self, sid: str, archived: bool) -> dict:
        self._study_or_404(sid)
        self.db.update_study_meta(sid, {"archived": int(archived)})
        return self.get_study(sid)

    def new_version(self, sid: str, base_version_id: str, ops: list[dict], note: str) -> dict:
        st, v, _, _ = self.load(sid, base_version_id)
        try:
            payload = apply_patch(v["payload"], ops)
        except PatchError as exc:
            raise BadRequest(str(exc), exc.details) from exc
        if content_hash(payload) == v["content_hash"]:
            raise BadRequest("The operations did not change the study (no new version created)")
        nv = self.db.add_version(sid, base_version_id, payload, content_hash(payload), note or "edit")
        return {"version_id": nv["version_id"], "version_no": nv["version_no"], "content_hash": nv["content_hash"], "parent_version_id": base_version_id}

    def version_diff(self, sid: str, vid: str, against: str) -> dict:
        _, a, _, _ = self.load(sid, against)
        _, b, _, _ = self.load(sid, vid)
        pa, pb = a["payload"], b["payload"]
        ea = {e["exchange_id"]: e for e in pa["product_system"]["exchanges"]}
        eb = {e["exchange_id"]: e for e in pb["product_system"]["exchanges"]}
        changes = []
        for eid in sorted(set(ea) | set(eb)):
            if eid not in ea:
                changes.append({"kind": "EXCHANGE_ADDED", "id": eid, "label": eb[eid]["flow_name"]})
            elif eid not in eb:
                changes.append({"kind": "EXCHANGE_REMOVED", "id": eid, "label": ea[eid]["flow_name"]})
            elif ea[eid] != eb[eid]:
                fields = sorted(k for k in set(ea[eid]) | set(eb[eid]) if ea[eid].get(k) != eb[eid].get(k))
                changes.append({"kind": "EXCHANGE_CHANGED", "id": eid, "label": eb[eid]["flow_name"], "fields": fields})
        pa_p = {p["param_id"]: p["value"] for p in pa["product_system"]["parameters"]}
        pb_p = {p["param_id"]: p["value"] for p in pb["product_system"]["parameters"]}
        for k in sorted(set(pa_p) | set(pb_p)):
            if pa_p.get(k) != pb_p.get(k):
                changes.append({"kind": "PARAMETER_CHANGED", "id": k, "from": pa_p.get(k), "to": pb_p.get(k)})
        sa = {s["scenario_id"]: s for s in pa["scenarios"]}
        sb = {s["scenario_id"]: s for s in pb["scenarios"]}
        for k in sorted(set(sa) | set(sb)):
            if k not in sa:
                changes.append({"kind": "SCENARIO_ADDED", "id": k, "label": sb[k]["name"]})
            elif k not in sb:
                changes.append({"kind": "SCENARIO_REMOVED", "id": k, "label": sa[k]["name"]})
            elif sa[k] != sb[k]:
                changes.append({"kind": "SCENARIO_CHANGED", "id": k, "label": sb[k]["name"]})
        return {"from_version": against, "to_version": vid, "changes": changes}

    # ------------------------------------------------------------------ inventory
    def inventory(self, sid: str, vid: str | None, scid: str | None, q: str | None, stage: str | None, provenance: str | None,
                  status: str | None, scope: str | None, sort: str, order: str, page: int, page_size: int) -> dict:
        st, v, ps, scs = self.load(sid, vid)
        sc = self.scenario(scs, scid, v["payload"]["baseline_scenario_id"])
        inv = resolve(ps, sc)
        res = calculate(inv)
        contrib = {r["exchange_id"]: r for r in res["contributions"]["by_exchange"]}
        rows = []
        lib = reference.factors()
        for re_ in inv.exchanges:
            e = re_.exchange
            c = contrib.get(e.exchange_id)
            fac = lib.get(e.factor_id) if e.factor_id else None
            rows.append({"exchange_id": e.exchange_id, "flow_name": e.flow_name, "process_name": e.process_name, "stage": e.stage.value,
                         "scope_level": e.scope_level.value, "component_group": e.component_group, "material_key": e.material_key,
                         "flow_category": e.flow_category.value, "status": re_.status, "status_reason": re_.reason,
                         "quantity": re_.quantity_value, "unit": re_.quantity_unit, "original_value": e.quantity.original_value,
                         "original_unit": e.quantity.original_unit, "quantity_mode": e.quantity.mode, "factor_id": e.factor_id,
                         "factor_name": fac.name if fac else (re_.factor.name if re_.factor else None), "geography": e.geography,
                         "reference_year": e.reference_year, "provenance_class": e.provenance_class.value if e.provenance_class else None,
                         "data_status": e.data_status.value, "source_ids": e.source_ids, "pedigree": e.pedigree.scores() if e.pedigree else None,
                         "uncertainty_kind": e.quantity.uncertainty.kind.value, "excluded": e.excluded,
                         "exclusion_type": e.exclusion.type.value if e.exclusion else None,
                         "value": c["value"] if c else None, "share": (c["value"] / res["total"]["value"]) if c and res["total"]["value"] else None,
                         "active_when": e.active_when,
                         "adaptation_method": e.adaptation.method if e.adaptation else None,
                         "global_proxy_reason": e.global_proxy.reason if e.global_proxy else None,
                         "future_data_target": e.global_proxy.future_data_target if e.global_proxy else None})
        if q:
            ql = q.lower()
            rows = [r for r in rows if ql in (r["flow_name"] + " " + r["exchange_id"] + " " + " ".join(r["source_ids"]) + " " + (r["material_key"] or "")).lower()]
        for key, val in (("stage", stage), ("provenance_class", provenance), ("status", status), ("scope_level", scope)):
            if val:
                rows = [r for r in rows if r[key] == val]
        reverse = order == "desc"
        if sort in ("value", "share", "quantity"):
            rows.sort(key=lambda r: (r[sort] is None, r[sort] if r[sort] is not None else 0), reverse=reverse)
            if reverse:
                rows = [r for r in rows if r[sort] is not None] + [r for r in rows if r[sort] is None]
        elif sort:
            rows.sort(key=lambda r: str(r.get(sort) or ""), reverse=reverse)
        total = len(rows)
        page_size = max(1, min(page_size, 500))
        start = (max(page, 1) - 1) * page_size
        filtered = any((q, stage, provenance, status, scope))
        filtered_total = math.fsum(r["value"] for r in rows if r["value"] is not None)
        return {"study_id": sid, "version_id": v["version_id"], "scenario_id": sc.scenario_id, "total_rows": total, "page": page,
                "page_size": page_size, "rows": rows[start:start + page_size], "core_total": res["total"]["value"],
                # Subtotal of the filtered rows, computed here so the UI never sums contributions itself.
                "filtered": filtered, "filtered_total": filtered_total,
                "filtered_share": (filtered_total / res["total"]["value"]) if res["total"]["value"] else None,
                "declared_masses": ps.declared_masses.model_dump(), "functional_unit": ps.functional_unit.model_dump()}

    def supply_chain(self, sid: str, vid: str | None, scid: str | None) -> dict:
        """Supply-chain network for one scenario (ADR-0013): nodes, links and the embodied CO2e each link carries."""
        st, v, ps, scs = self.load(sid, vid)
        sc = self.scenario(scs, scid, v["payload"]["baseline_scenario_id"])
        inv = resolve(ps, sc)
        res = calculate(inv)
        net = build_supply_chain(inv, res)
        return {"study_id": sid, "version_id": v["version_id"], "scenario_id": sc.scenario_id, "scenario_name": sc.name,
                "functional_unit": ps.functional_unit.model_dump(), "unit": f"kg CO2e per {ps.functional_unit.description}",
                "synthetic": bool(ps.synthetic), **net}

    def exchange_detail(self, sid: str, eid: str, vid: str | None, scid: str | None) -> dict:
        st, v, ps, scs = self.load(sid, vid)
        sc = self.scenario(scs, scid, v["payload"]["baseline_scenario_id"])
        inv = resolve(ps, sc)
        try:
            re_ = inv.by_id(eid)
        except KeyError as exc:
            raise NotFound(f"Exchange '{eid}' not found") from exc
        e = re_.exchange
        res = calculate(inv)
        row = next((r for r in res["contributions"]["by_exchange"] if r["exchange_id"] == eid), None)
        reg = reference.sources()
        sids = sorted(set(e.source_ids) | (set(re_.factor.source_ids) if re_.factor else set()) |
                      ({s for c in re_.factor.components for s in c.source_ids} if re_.factor else set()))
        factor = None
        if re_.factor:
            factor = {"factor_id": re_.factor.factor_id, "name": re_.factor.name, "unit": re_.factor.unit, "limitations": re_.factor.limitations,
                      "explanation": re_.factor.explanation,
                      "pedigree": re_.factor.pedigree.model_dump() if re_.factor.pedigree else None,
                      "pedigree_description": describe(re_.factor.pedigree, BASIC_VARIANCE["FACTOR"]) if re_.factor.pedigree else None,
                      "components": [{"component_id": c.component_id, "label": c.label, "gas": c.gas, "unit": c.unit, "const": c.const,
                                      "expression": {"mul": c.mul, "div": c.div, "one_minus_div": c.one_minus_div,
                                                     "weight_param": c.weight_param, "weight_complement": c.weight_complement},
                                      "gwp": c.gwp, "provenance_class": c.provenance_class, "source_ids": c.source_ids,
                                      "characterisation_basis": c.characterisation_basis, "notes": c.notes,
                                      "uncertainty": c.uncertainty.model_dump(mode="json", exclude_none=True)} for c in re_.factor.components]}
        used_params = set()
        q = e.quantity
        if q.mode == "PARAM":
            used_params.add(q.param)
        if q.mode == "TRANSPORT":
            used_params.update([q.mass_param, q.distance_param])
        if re_.factor:
            for c in re_.factor.components:
                used_params.update([*c.mul, *c.div, *c.one_minus_div] + ([c.weight_param] if c.weight_param else []))
        params = [{"param_id": p, "label": inv.params[p].label, "value": inv.params[p].value, "unit": inv.params[p].unit,
                   "data_status": inv.params[p].data_status, "origin": inv.params[p].origin, "source_ids": inv.params[p].source_ids,
                   "uncertainty": inv.params[p].uncertainty.model_dump(mode="json", exclude_none=True)} for p in sorted(used_params) if p in inv.params]
        anns = [a for a in self.db.annotations(sid) if a["target_type"] == "exchange" and a["target_id"] == eid]
        return {"exchange": e.model_dump(mode="json"), "status": re_.status, "status_reason": re_.reason, "resolved_quantity": re_.quantity_value,
                "resolved_unit": re_.quantity_unit, "factor": factor, "contribution": row, "parameters": params,
                "pedigree_description": describe(e.pedigree, e.quantity.uncertainty.basic_variance or BASIC_VARIANCE.get(e.flow_category.value, 0.0006))
                if e.pedigree else None,
                "provenance_definition": PROVENANCE_DEFINITIONS[e.provenance_class] if e.provenance_class else None,
                "sources": [reg[s].model_dump(mode="json") for s in sids if s in reg], "annotations": anns,
                "total": res["total"]["value"], "scenario_id": sc.scenario_id, "version_id": v["version_id"]}

    # ------------------------------------------------------------------ scenarios
    def scenarios(self, sid: str, vid: str | None) -> dict:
        st, v, ps, scs = self.load(sid, vid)
        return {"baseline_scenario_id": v["payload"]["baseline_scenario_id"], "scenarios": [s.model_dump(mode="json") for s in scs],
                "templates": self.templates(), "electricity": self.electricity(), "eol": reference.eol(),
                "parameters": [p.model_dump(mode="json") for p in ps.parameters]}

    def resolved_scenario(self, sid: str, scid: str, vid: str | None) -> dict:
        st, v, ps, scs = self.load(sid, vid)
        base = self.scenario(scs, None, v["payload"]["baseline_scenario_id"])
        sc = self.scenario(scs, scid, v["payload"]["baseline_scenario_id"])
        inv_b, inv_s = resolve(ps, base), resolve(ps, sc)
        # Only product-system parameters are scenario-overridable; electricity-model parameters are driven by settings.
        ps_params = {p.param_id: p for p in ps.parameters}
        return {"scenario": sc.model_dump(mode="json"), "baseline_scenario_id": base.scenario_id,
                "parameters": [{"param_id": p.param_id, "label": p.label, "value": p.value, "unit": p.unit, "data_status": p.data_status,
                                "origin": p.origin, "baseline_value": p.baseline_value, "source_ids": p.source_ids,
                                "uncertainty": p.uncertainty.model_dump(mode="json", exclude_none=True),
                                "overridable": bool(ps_params[p.param_id].scenario_overridable) if p.param_id in ps_params else False,
                                "min_value": ps_params[p.param_id].min_value if p.param_id in ps_params else None,
                                "max_value": ps_params[p.param_id].max_value if p.param_id in ps_params else None,
                                "notes": p.notes} for p in inv_s.params.values()],
                "electricity": inv_s.electricity, "changes_vs_baseline": diff_resolved(inv_b, inv_s),
                "active_exchanges": [e.exchange_id for e in inv_s.exchanges if e.status == "INCLUDED"],
                "inactive_exchanges": [e.exchange_id for e in inv_s.exchanges if e.status == "INACTIVE"]}

    # ------------------------------------------------------------------ calculation runs
    def calculate(self, sid: str, scid: str | None, vid: str | None = None) -> dict:
        st, v, ps, scs = self.load(sid, vid)
        sc = self.scenario(scs, scid, v["payload"]["baseline_scenario_id"])
        try:
            inv = resolve(ps, sc)
        except Exception as exc:
            raise BadRequest(f"Scenario cannot be resolved: {exc}") from exc
        res = calculate(inv)
        cached = self.db.find_run(sid, v["version_id"], sc.scenario_id, "DETERMINISTIC", res["input_hash"])
        if cached:
            return self._run_payload(cached)
        meta = {"study_id": sid, "study_title": st["title"], "version_id": v["version_id"], "version_no": v["version_no"],
                "content_hash": v["content_hash"]}
        res["study"] = meta
        rid = self.db.insert_run(study_id=sid, version_id=v["version_id"], scenario_id=sc.scenario_id, kind="DETERMINISTIC",
                                 input_hash=res["input_hash"], engine_version=ENGINE_VERSION, method_id=METHOD_ID, settings=None,
                                 result=res, headline=res["total"]["value"])
        return self._run_payload(self.db.run(rid))

    def _run_payload(self, row: dict) -> dict:
        return {"run_id": row["run_id"], "study_id": row["study_id"], "version_id": row["version_id"], "scenario_id": row["scenario_id"],
                "kind": row["kind"], "input_hash": row["input_hash"], "engine_version": row["engine_version"], "method_id": row["method_id"],
                "settings": row["settings"], "created_at": row["created_at"], "result": row["result"]}

    def get_run(self, rid: str) -> dict:
        r = self.db.run(rid)
        if not r:
            raise NotFound(f"Run '{rid}' not found")
        return self._run_payload(r)

    def list_runs(self, sid: str, kind: str | None, scid: str | None) -> list[dict]:
        self._study_or_404(sid)
        return self.db.runs(sid, kind, scid)

    def spread(self, sid: str, vid: str | None, scenario_ids: list[str] | None) -> dict:
        st, v, ps, scs = self.load(sid, vid)
        out = []
        for sc in scs:
            if scenario_ids and sc.scenario_id not in scenario_ids:
                continue
            try:
                r = self.calculate(sid, sc.scenario_id, v["version_id"])["result"]
            except BadRequest as exc:
                out.append({"scenario_id": sc.scenario_id, "name": sc.name, "error": str(exc)})
                continue
            mc = self.db.runs(sid, "MONTE_CARLO", sc.scenario_id, limit=1)
            mc_full = self.db.run(mc[0]["run_id"]) if mc and mc[0]["version_id"] == v["version_id"] else None
            out.append({"scenario_id": sc.scenario_id, "name": sc.name, "kind": sc.kind, "total": r["total"]["value"],
                        "cell_level_subtotal": r.get("cell_level_subtotal"), "provenance": r["contributions"]["by_provenance"],
                        "unresolved": len(r["unresolved"]), "eol_net": r["eol_extension"]["net"] if r.get("eol_extension") else None,
                        "settings": r["scenario"]["settings"],
                        "monte_carlo": ({"p5": mc_full["result"]["statistics"]["p5"], "median": mc_full["result"]["statistics"]["median"],
                                         "p95": mc_full["result"]["statistics"]["p95"], "run_id": mc_full["run_id"],
                                         "runs": mc_full["result"]["settings"]["runs"], "seed": mc_full["result"]["settings"]["seed"]} if mc_full else None)})
        totals = [o["total"] for o in out if "total" in o]
        return {"study_id": sid, "version_id": v["version_id"], "scenarios": out,
                "between_scenario_spread": {"min": min(totals) if totals else None, "max": max(totals) if totals else None,
                                            "label": "Spread BETWEEN named scenarios (assumption choices) — distinct from within-scenario Monte Carlo uncertainty."}}

    def compare(self, sid: str, scid_a: str, scid_b: str, vid: str | None = None) -> dict:
        st, v, ps, scs = self.load(sid, vid)
        a_run = self.calculate(sid, scid_a, v["version_id"])
        b_run = self.calculate(sid, scid_b, v["version_id"])
        out = self._compare_results(a_run, b_run)
        inv_a = resolve(ps, self.scenario(scs, scid_a, v["payload"]["baseline_scenario_id"]))
        inv_b = resolve(ps, self.scenario(scs, scid_b, v["payload"]["baseline_scenario_id"]))
        out["changed_variables"] = diff_resolved(inv_a, inv_b)
        return out

    def compare_runs(self, rid_a: str, rid_b: str) -> dict:
        return self._compare_results(self.get_run(rid_a), self.get_run(rid_b))

    def _compare_results(self, a_run: dict, b_run: dict) -> dict:
        a, b = a_run["result"], b_run["result"]
        comp = comparability(a, b)
        out = {"a": {"run_id": a_run["run_id"], "scenario": a["scenario"], "product_system": a["product_system"], "total": a["total"]},
               "b": {"run_id": b_run["run_id"], "scenario": b["scenario"], "product_system": b["product_system"], "total": b["total"]},
               "comparability": comp}
        if not comp["comparable"]:
            out["deltas"] = None
            return out
        ea = {r["exchange_id"]: r for r in a["contributions"]["by_exchange"]}
        eb = {r["exchange_id"]: r for r in b["contributions"]["by_exchange"]}
        rows = []
        for eid in sorted(set(ea) | set(eb)):
            va, vb = ea.get(eid, {}).get("value", 0.0), eb.get(eid, {}).get("value", 0.0)
            if abs(vb - va) > 1e-12:
                name = (eb.get(eid) or ea.get(eid))["flow_name"]
                rows.append({"exchange_id": eid, "flow_name": name, "a": va, "b": vb, "delta": vb - va,
                             "stage": (eb.get(eid) or ea.get(eid))["stage"]})
        rows.sort(key=lambda r: -abs(r["delta"]))
        sa = {s["key"]: s["value"] for s in a["contributions"]["by_stage"]}
        sb = {s["key"]: s["value"] for s in b["contributions"]["by_stage"]}
        ta, tb = a["total"]["value"], b["total"]["value"]
        out["deltas"] = {"total_a": ta, "total_b": tb, "absolute": tb - ta, "relative": (tb - ta) / ta if ta else None,
                         "by_exchange": rows, "by_stage": [{"key": k, "a": sa.get(k, 0.0), "b": sb.get(k, 0.0), "delta": sb.get(k, 0.0) - sa.get(k, 0.0)}
                                                           for k in sa], "reconciles": abs(sum(r["delta"] for r in rows) - (tb - ta)) < 1e-9}
        return out

    # ------------------------------------------------------------------ Monte Carlo jobs
    def start_monte_carlo(self, sid: str, scid: str | None, runs: int, seed: int, vid: str | None = None) -> dict:
        st, v, ps, scs = self.load(sid, vid)
        sc = self.scenario(scs, scid, v["payload"]["baseline_scenario_id"])
        if not (100 <= runs <= 200_000):
            raise BadRequest("runs must be between 100 and 200000")
        if seed < 0 or seed > 2**63 - 1:
            raise BadRequest("seed must be a non-negative 64-bit integer")
        inv = resolve(ps, sc)
        from lca_core.calculation import input_hash
        ih = input_hash(inv)
        settings = {"runs": runs, "seed": seed}
        cached = self.db.find_run(sid, v["version_id"], sc.scenario_id, "MONTE_CARLO", ih, settings)
        jid = self.db.create_job("MONTE_CARLO", {"study_id": sid, "version_id": v["version_id"], "scenario_id": sc.scenario_id, **settings})
        if cached:
            self.db.update_job(jid, status="SUCCEEDED", progress=1.0, run_id=cached["run_id"])
            return self.job(jid)

        def work():
            try:
                self.db.update_job(jid, status="RUNNING", progress=0.05)
                res = run_monte_carlo(inv, runs=runs, seed=seed, progress=lambda p: self.db.update_job(jid, progress=float(p)))
                res["study"] = {"study_id": sid, "version_id": v["version_id"], "version_no": v["version_no"]}
                rid = self.db.insert_run(study_id=sid, version_id=v["version_id"], scenario_id=sc.scenario_id, kind="MONTE_CARLO", input_hash=ih,
                                         engine_version=ENGINE_VERSION, method_id=METHOD_ID, settings=settings, result=res,
                                         headline=res["statistics"]["median"])
                self.db.update_job(jid, status="SUCCEEDED", progress=1.0, run_id=rid)
            except Exception as exc:  # surfaced to the UI; never swallowed silently
                self.db.update_job(jid, status="FAILED", error=f"{type(exc).__name__}: {exc}")

        if os.environ.get("HV_SYNC_JOBS") == "1":
            work()
        else:
            _EXECUTOR.submit(work)
        return self.job(jid)

    def job(self, jid: str) -> dict:
        j = self.db.job(jid)
        if not j:
            raise NotFound(f"Job '{jid}' not found")
        out = {k: j[k] for k in ("job_id", "kind", "status", "progress", "run_id", "error", "params", "created_at", "updated_at")}
        if j["status"] == "SUCCEEDED" and j["run_id"]:
            out["run"] = self.get_run(j["run_id"])
        return out

    # ------------------------------------------------------------------ validation / benchmarks
    def validation(self, sid: str, scid: str | None, vid: str | None = None) -> dict:
        st, v, ps, scs = self.load(sid, vid)
        sc = self.scenario(scs, scid, v["payload"]["baseline_scenario_id"])
        rep = run_validation(ps, sc)
        golden = None
        if st["seed_hash"]:
            golden_path = reference.data_dir().parent / "tests" / "fixtures" / "golden_results.json"
            if golden_path.exists() and st["seed_hash"] == v["content_hash"] and sc.template_id:
                g = json.loads(golden_path.read_text())["results"].get(ps.product_system_id, {}).get(sc.template_id)
                if g:
                    cur = calculate(resolve(ps, sc))["total"]["value"]
                    ok = abs(cur - g["total"]) <= 1e-9
                    golden = {"check_id": "REGRESSION", "name": "Regression fixture (golden result for the unmodified seeded study)",
                              "status": "PASS" if ok else "FAIL", "summary": f"Current {cur:.6f} vs golden {g['total']:.6f} kgCO2e",
                              "details": {"golden": g, "current": cur}, "affected": []}
        if golden is None:
            golden = {"check_id": "REGRESSION", "name": "Regression fixture", "status": "INFO",
                      "summary": "Not applicable — study modified since seeding or scenario not from a template (fixtures cover seeded studies).",
                      "details": {}, "affected": []}
        rep["checks"].append(golden)
        rep["counts"][golden["status"]] = rep["counts"].get(golden["status"], 0) + 1
        if golden["status"] == "FAIL":
            rep["overall"] = "FAIL"
        rid = self.db.insert_run(study_id=sid, version_id=v["version_id"], scenario_id=sc.scenario_id, kind="VALIDATION",
                                 input_hash=rep["input_hash"], engine_version=ENGINE_VERSION, method_id=METHOD_ID, settings=None,
                                 result=rep, headline=None)
        return rep | {"run_id": rid, "version_id": v["version_id"]}

    def reproduce(self, sid: str, bid: str, scid: str | None, vid: str | None = None) -> dict:
        st, v, ps, scs = self.load(sid, vid)
        sc = self.scenario(scs, scid, v["payload"]["baseline_scenario_id"])
        try:
            return reproduce_benchmark(ps, sc, bid)
        except KeyError as exc:
            raise NotFound(f"Benchmark '{bid}' not found") from exc
        except ValueError as exc:
            raise BadRequest(str(exc)) from exc

    def benchmarks(self) -> list[dict]:
        return reference.benchmarks()

    # ------------------------------------------------------------------ export / narrative
    def _package(self, sid: str, scid: str | None, vid: str | None, mc_run_id: str | None, include_validation: bool = True) -> dict:
        st, v, ps, scs = self.load(sid, vid)
        sc = self.scenario(scs, scid, v["payload"]["baseline_scenario_id"])
        run = self.calculate(sid, sc.scenario_id, v["version_id"])
        inv = resolve(ps, sc)
        mc = None
        if mc_run_id:
            r = self.get_run(mc_run_id)
            if r["kind"] != "MONTE_CARLO" or r["study_id"] != sid or r["scenario_id"] != sc.scenario_id:
                raise BadRequest("mc_run_id must be a Monte Carlo run of the same study and scenario")
            mc = r["result"]
        else:
            last = self.db.runs(sid, "MONTE_CARLO", sc.scenario_id, limit=1)
            if last and last[0]["version_id"] == v["version_id"]:
                mc = self.get_run(last[0]["run_id"])["result"]
        val = run_validation(ps, sc) if include_validation else None
        meta = {"study_id": sid, "title": st["title"], "version_id": v["version_id"], "version_no": v["version_no"],
                "content_hash": v["content_hash"], "run_id": run["run_id"], "status": st["status"]}
        return build_package(study_meta=meta, ps=ps, scenario=sc, inv=inv, result=run["result"], mc=mc, validation=val)

    def export(self, sid: str, scid: str | None, fmt: str, vid: str | None = None, mc_run_id: str | None = None) -> tuple[bytes, str, str]:
        pkg = self._package(sid, scid, vid, mc_run_id)
        safe = re.sub(r"[^A-Za-z0-9._-]+", "_", f"haritvahan_{sid}_v{pkg['study']['version_no']}_{pkg['scenario']['scenario_id']}")
        self.db.audit("EXPORT", "study", sid, {"format": fmt, "scenario_id": pkg["scenario"]["scenario_id"], "run_id": pkg["study"]["run_id"]})
        if fmt == "json":
            return json.dumps(pkg, indent=2, ensure_ascii=False, default=str).encode(), "application/json", f"{safe}.json"
        if fmt == "csv":
            import io
            import zipfile
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
                for name, content in export_csv_bundle(pkg).items():
                    z.writestr(name, content)
            return buf.getvalue(), "application/zip", f"{safe}_csv.zip"
        if fmt == "xlsx":
            return export_xlsx(pkg), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", f"{safe}.xlsx"
        if fmt == "html":
            return export_html(pkg).encode(), "text/html; charset=utf-8", f"{safe}.html"
        if fmt == "pdf":
            return export_pdf(pkg), "application/pdf", f"{safe}.pdf"
        if fmt == "zip":
            return export_zip(pkg), "application/zip", f"{safe}_package.zip"
        raise BadRequest("format must be one of json, csv, xlsx, html, pdf, zip")

    def narrative(self, sid: str, scid: str | None, vid: str | None = None) -> dict:
        pkg = self._package(sid, scid, vid, None)
        return pkg["narrative"] | {"scenario_id": pkg["scenario"]["scenario_id"], "run_id": pkg["study"]["run_id"]}

    # ------------------------------------------------------------------ ingestion
    def ingest(self, sid: str, filename: str, content_type: str | None, data: bytes, mode: str, base_version_id: str | None) -> dict:
        st, v, ps, scs = self.load(sid, base_version_id)
        if mode not in ("append", "replace"):
            raise BadRequest("mode must be 'append' or 'replace'")
        aid = self.db.insert_artifact(filename, content_type, sha256_bytes(data), data)
        existing = set() if mode == "replace" else {e.exchange_id for e in ps.exchanges}
        rep = parse_inventory_file(filename, data, existing)
        report = rep.as_dict()
        promoted = None
        if rep.status == "SUCCEEDED":
            try:
                nv = self.new_version(sid, v["version_id"], [{"op": "import_exchanges", "mode": mode, "exchanges": rep.exchanges}],
                                      f"Imported {rep.rows_valid} exchange(s) from {filename} ({mode})")
                promoted = nv["version_id"]
            except (BadRequest, ConflictError) as exc:
                report["status"] = "FAILED"
                report["errors"].append({"row": None, "code": "PROMOTION_FAILED", "message": str(exc)})
        status = report["status"]
        report["note"] = ("Promoted to a new study version." if promoted else
                          "Not promoted: failed or partial imports never overwrite the last known good inventory. Fix the errors and re-upload.")
        iid = self.db.insert_ingestion(sid, aid, status, report, v["version_id"], promoted)
        self.db.audit("INGEST", "study", sid, {"ingestion_id": iid, "status": status, "artifact_id": aid})
        return {"ingestion_id": iid, "artifact_id": aid, "status": status, "promoted_version_id": promoted, "report": report}

    def validate_inventory_file(self, filename: str, data: bytes, base_product_system_id: str | None, mode: str) -> dict:
        """Check an inventory file exactly as an import would, without storing it or changing any study (ADR-0013)."""
        if mode not in ("append", "replace"):
            raise BadRequest("mode must be 'append' or 'replace'")
        existing: set[str] = set()
        if mode == "append":
            base = base_product_system_id or "PS-LFP-E2W3W-PACK"
            if base not in reference.CASE_STUDY_FILES:
                raise BadRequest(f"Unknown base product system '{base}'")
            existing = {e["exchange_id"] for e in reference.case_study_raw(base)["exchanges"]}
        rep = parse_inventory_file(filename, data, existing)
        report = rep.as_dict()
        preview = [{k: e.get(k) for k in ("exchange_id", "flow_name", "stage", "flow_category", "provenance_class", "data_status")}
                   for e in rep.exchanges[:50]]
        report["note"] = ("Every row is valid; the file can be imported." if rep.status == "SUCCEEDED" else
                          "Fix the listed rows before importing: partial or failed files are never imported.")
        return {"status": rep.status, "filename": filename, "mode": mode, "stored": False, "report": report, "preview": preview}

    def ingestions(self, sid: str) -> list[dict]:
        self._study_or_404(sid)
        return self.db.ingestions(sid)

    # ------------------------------------------------------------------ annotations / audit
    def annotations(self, sid: str) -> list[dict]:
        self._study_or_404(sid)
        return self.db.annotations(sid)

    def add_annotation(self, sid: str, body: dict) -> dict:
        st = self._study_or_404(sid)
        text = (body.get("body") or "").strip()
        if not text or len(text) > 4000:
            raise BadRequest("Annotation body must be 1–4000 characters")
        aid = self.db.add_annotation(sid, body.get("version_id") or st["current_version_id"], body.get("target_type", "study"),
                                     body.get("target_id"), (body.get("author") or "reviewer")[:80], text)
        return next(a for a in self.db.annotations(sid) if a["annotation_id"] == aid)

    def set_annotation(self, aid: str, status: str, actor: str) -> dict:
        if status not in ("OPEN", "RESOLVED"):
            raise BadRequest("status must be OPEN or RESOLVED")
        a = self.db.set_annotation_status(aid, status, actor)
        if not a:
            raise NotFound(f"Annotation '{aid}' not found")
        return a

    def save_template(self, sid: str, scid: str, name: str | None) -> dict:
        """Save a scenario's settings and overrides as a reusable template (P1 'saved scenario templates')."""
        from .db import new_id
        st, v, ps, scs = self.load(sid)
        sc = self.scenario(scs, scid, v["payload"]["baseline_scenario_id"])
        tid = new_id("TPL-USER")
        rec = {"template_id": tid, "name": (name or sc.name)[:120], "kind": sc.kind,
               "description": sc.description or f"Saved from study {sid}, scenario {scid}",
               "settings": sc.settings.model_dump(mode="json", exclude_defaults=True), "parameter_overrides": sc.parameter_overrides,
               "confidence": sc.confidence, "source_ids": sc.source_ids, "saved_from": {"study_id": sid, "scenario_id": scid,
                                                                                        "version_id": v["version_id"]}}
        self.db.add_user_template(tid, rec)
        return rec | {"origin": "USER"}

    # ------------------------------------------------------------------ cars module (ADR-0014)
    @staticmethod
    def _car_settings(grid: str | None, lifetime_km: str | None) -> tuple[str, float]:
        g = grid or "today"
        try:
            return g, cars.check_lifetime(lifetime_km if lifetime_km not in (None, "") else 150_000)
        except cars.VehicleModelError as exc:
            raise BadRequest(str(exc)) from exc

    def _extra(self) -> str:
        """The cars added in the workbench, in the canonical form the cars model takes (ADR-0015)."""
        added = self.db.user_vehicles()
        return cars.make_extra([a["entry"] for a in added], [v for a in added for v in a["values"]])

    def vehicles(self) -> dict:
        return cars.list_vehicles(self._extra())

    def vehicles_compare(self, grid: str | None, lifetime_km: str | None, runs: str | None, seed: str | None) -> dict:
        g, L = self._car_settings(grid, lifetime_km)
        try:
            n = int(runs) if runs not in (None, "") else DEFAULT_RUNS
            s = int(seed) if seed not in (None, "") else DEFAULT_SEED
        except ValueError as exc:
            raise BadRequest("runs and seed must be whole numbers") from exc
        return _cached_compare(g, L, n, s, self._extra())

    def vehicle_detail(self, vehicle_id: str, grid: str | None, lifetime_km: str | None) -> dict:
        g, L = self._car_settings(grid, lifetime_km)
        try:
            return cars.vehicle_detail(vehicle_id, g, L, self._extra())
        except KeyError as exc:
            raise NotFound(f"Vehicle '{vehicle_id}' not found") from exc
        except cars.VehicleModelError as exc:
            raise BadRequest(str(exc)) from exc

    # ---- adding cars (ADR-0015)
    def vehicle_card_template(self) -> dict:
        return car_cards.template()

    def _known_sources(self) -> dict[str, dict]:
        out = car_cards.known_register_sources()
        for s in self.db.user_sources():
            out[s["source_id"]] = {"source_type": s.get("source_type"), "geography": s.get("geography"), "title": s.get("title")}
        return out

    def _build_card(self, card: Any) -> dict:
        added = self.db.user_vehicles(include_archived=True)
        names = {" ".join(x for x in (v.brand, v.model, v.variant) if x).lower() for v in cars.fleet(self._extra())}
        ids = {v.id for v in cars.vehicles()} | {a["vehicle_id"] for a in added}
        return car_cards.build(card, taken_ids=ids, taken_names=names, known_sources=self._known_sources())

    def vehicle_check(self, card: Any, grid: str | None = None, lifetime_km: str | None = None) -> dict:
        """Check a car card and preview its result. Stores nothing."""
        g, L = self._car_settings(grid, lifetime_km)
        if g not in cars.GRIDS:
            raise BadRequest(f"grid must be one of {', '.join(cars.GRIDS)}")
        built = self._build_card(card)
        if built.get("errors"):
            return {"ok": False, "errors": built["errors"], "warnings": built.get("warnings", [])}
        try:
            pv = cars.preview(built["entry"], built["values"], g, L, self._extra())
        except (cars.VehicleModelError, VehicleDataError) as exc:
            msg = str(exc)
            if "too little mass for the body" in msg:
                msg = ("The kerb weight is too low for this battery, motor or engine: almost nothing would be left for the body. "
                       "Check the kerb weight and the battery or engine size.")
            return {"ok": False, "errors": [{"step": "figures", "field": "figures.kerb_kg", "message": msg}], "warnings": built["warnings"]}
        errors = []
        if not pv["glider_ok"]:
            errors.append({"step": "figures", "field": "figures.kerb_kg",
                           "message": f"Once the powertrain is taken out, the body would be {pv['glider_share']:.0%} of the kerb weight; "
                                      "50 to 90% is plausible. Check the kerb weight and the battery or engine size."})
        return {"ok": not errors, "errors": errors, "warnings": built["warnings"], "vehicle_id": built["vehicle_id"], "name": built["name"],
                "new_sources": [s["source_id"] for s in built["sources"]], "preview": pv}

    def vehicle_add(self, card: Any) -> dict:
        chk = self.vehicle_check(card)
        if not chk["ok"]:
            raise BadRequest("The car card has problems; check it first", {"errors": chk["errors"], "warnings": chk["warnings"]})
        built = self._build_card(card)
        record = {"name": built["name"], "entry": built["entry"], "values": built["values"], "card": card,
                  "source_ids": [s["source_id"] for s in built["sources"]]}
        self.db.add_user_vehicle(built["vehicle_id"], record, built["sources"])
        return {"vehicle_id": built["vehicle_id"], "name": built["name"], "status": "ACTIVE", "new_sources": record["source_ids"],
                "warnings": built["warnings"], "preview": chk["preview"],
                "note": "Added to the comparison. Its new sources start as PENDING_APPROVAL until someone reviews them."}

    def vehicle_archive(self, vehicle_id: str) -> dict:
        if any(v.id == vehicle_id for v in cars.vehicles()):
            raise BadRequest("Cars from the team's list are reference data; remove one by changing data/reference/vehicles.json.")
        if not self.db.archive_user_vehicle(vehicle_id):
            raise NotFound(f"No added car '{vehicle_id}'")
        return {"vehicle_id": vehicle_id, "status": "ARCHIVED"}

    def vehicle_card(self, vehicle_id: str) -> dict:
        rec = next((a for a in self.db.user_vehicles(include_archived=True) if a["vehicle_id"] == vehicle_id), None)
        if rec is None:
            if any(v.id == vehicle_id for v in cars.vehicles()):
                raise BadRequest("Cars from the team's list have no car card; their entry is in data/reference/vehicles.json.")
            raise NotFound(f"No added car '{vehicle_id}'")
        sources = [s for s in self.db.user_sources() if s["source_id"] in rec.get("source_ids", [])]
        return {"vehicle_id": vehicle_id, "name": rec.get("name"), "status": rec["status"], "added_at": rec["created_at"],
                "card": rec["card"], "entry": rec["entry"], "values": rec["values"], "sources": sources,
                "promotion": "To move this car into the curated list: add the new source records to data/reference/sources.json, add "
                             "each value to its source's values_used, and add the entry to data/reference/vehicles.json."}

    def vehicle_network(self, vehicle_id: str, grid: str | None, lifetime_km: str | None) -> dict:
        g, L = self._car_settings(grid, lifetime_km)
        extra = self._extra()
        try:
            net = cars.network(vehicle_id, g, L, extra)
            v = cars.vehicle(vehicle_id, extra)
        except KeyError as exc:
            raise NotFound(f"Vehicle '{vehicle_id}' not found") from exc
        except cars.VehicleModelError as exc:
            raise BadRequest(str(exc)) from exc
        label = next(s["label"] for s in reference.vehicles()["grid_scenarios"] if s["id"] == g)
        return {"study_id": "CARS", "version_id": reference.vehicles()["dataset_version"], "scenario_id": g,
                "scenario_name": f"{v.brand} {v.model}, {label}, {indian_grouping(L)} km", "unit": f"kg CO2e per car over {indian_grouping(L)} km",
                "functional_unit": {"description": f"one {v.brand} {v.model} over {indian_grouping(L)} km", "unit": "car-lifetime"},
                "synthetic": False, "settings": {"grid": g, "lifetime_km": L}, **net}

    # ------------------------------------------------------------------ search
    def search(self, q: str) -> dict:
        ql = (q or "").strip().lower()
        if len(ql) < 2:
            return {"query": q, "results": []}
        res: list[dict] = []
        for st in self.db.studies(include_archived=False):
            if ql in (st["title"] + " " + (st["description"] or "")).lower():
                res.append({"type": "study", "id": st["study_id"], "label": st["title"], "detail": st["product_system_type"]})
            v = self.db.version(st["current_version_id"])
            for e in v["payload"]["product_system"]["exchanges"]:
                hay = f"{e['exchange_id']} {e['flow_name']} {e.get('material_key') or ''}".lower()
                if ql in hay:
                    res.append({"type": "exchange", "id": e["exchange_id"], "study_id": st["study_id"], "label": e["flow_name"],
                                "detail": f"{st['title']} · {e['stage']}"})
            for s in v["payload"]["scenarios"]:
                if ql in s["name"].lower():
                    res.append({"type": "scenario", "id": s["scenario_id"], "study_id": st["study_id"], "label": s["name"], "detail": st["title"]})
        for s in self.sources():
            if ql in f"{s['source_id']} {s['title']} {s['publisher']} {s.get('authors') or ''}".lower():
                res.append({"type": "source", "id": s["source_id"], "label": s["title"], "detail": s["publisher"]})
        for f in reference.factors().values():
            if ql in f"{f.factor_id} {f.name}".lower():
                res.append({"type": "factor", "id": f.factor_id, "label": f.name, "detail": f.unit})
        for b in reference.benchmarks():
            if ql in b["label"].lower() or ql in b["benchmark_id"].lower():
                res.append({"type": "benchmark", "id": b["benchmark_id"], "label": b["label"], "detail": b["kind"]})
        return {"query": q, "results": res[:60]}


@functools.lru_cache(maxsize=48)
def _cached_compare(grid: str, lifetime_km: float, runs: int, seed: int, extra: str = "") -> dict:
    try:
        return cars.compare(grid, lifetime_km, runs, seed, extra)
    except cars.VehicleModelError as exc:
        raise BadRequest(str(exc)) from exc
