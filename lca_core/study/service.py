"""Study versioning logic (P0.1) — pure functions over immutable version payloads.

A version payload contains the product system (scope, parameters, inventory) and the scenario set.
Every edit produces a NEW payload (copy-on-write) with its own content hash; prior versions and the
results computed from them are never overwritten.
"""
from __future__ import annotations

import copy
from typing import Any

from pydantic import ValidationError

from ..domain.models import Exchange, ProductSystem, Scenario
from ..hashing import sha256_of
from ..scenarios.resolver import scenario_from_template


class PatchError(ValueError):
    def __init__(self, message: str, details: list | None = None):
        super().__init__(message)
        self.details = details or []


def validate_payload(payload: dict) -> tuple[ProductSystem, list[Scenario]]:
    try:
        ps = ProductSystem.model_validate(payload["product_system"])
        scs = [Scenario.model_validate(s) for s in payload["scenarios"]]
    except ValidationError as exc:
        raise PatchError("Invalid study payload", [{"loc": ".".join(str(x) for x in e["loc"]), "msg": e["msg"]} for e in exc.errors()]) from exc
    ids = [s.scenario_id for s in scs]
    if len(ids) != len(set(ids)):
        raise PatchError("Duplicate scenario ids")
    if payload.get("baseline_scenario_id") not in ids:
        raise PatchError("baseline_scenario_id must reference an existing scenario")
    return ps, scs


def content_hash(payload: dict) -> str:
    return sha256_of(payload)


def seed_payload(product_system: dict, template_ids: list[str]) -> dict:
    scenarios = []
    for tid in template_ids:
        sc = scenario_from_template(tid)
        scenarios.append(sc.model_dump(mode="json"))
    payload = {"product_system": product_system, "scenarios": scenarios, "baseline_scenario_id": scenarios[0]["scenario_id"]}
    validate_payload(payload)
    return payload


def _find(items: list[dict], key: str, value: str) -> int:
    for i, it in enumerate(items):
        if it.get(key) == value:
            return i
    raise PatchError(f"No item with {key}='{value}'")


def _deep_merge(base: dict, changes: dict) -> dict:
    out = copy.deepcopy(base)
    for k, v in changes.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = v
    return out


def apply_patch(payload: dict, ops: list[dict[str, Any]]) -> dict:
    if not ops:
        raise PatchError("No operations supplied")
    p = copy.deepcopy(payload)
    ps = p["product_system"]
    for i, op in enumerate(ops):
        kind = op.get("op")
        try:
            if kind == "update_exchange":
                idx = _find(ps["exchanges"], "exchange_id", op["exchange_id"])
                changes = dict(op.get("changes") or {})
                if "exchange_id" in changes and changes["exchange_id"] != op["exchange_id"]:
                    raise PatchError("exchange_id cannot be renamed (create a new exchange instead)")
                ps["exchanges"][idx] = _deep_merge(ps["exchanges"][idx], changes)
                q = ps["exchanges"][idx].get("quantity", {})
                if q.get("mode") == "LITERAL" and "quantity" in changes and "canonical_value" in changes["quantity"] and "original_value" not in changes["quantity"]:
                    raise PatchError("Editing a quantity requires both original_value/unit and canonical_value (originals are retained)")
            elif kind == "add_exchange":
                Exchange.model_validate(op["exchange"])
                ps["exchanges"].append(op["exchange"])
            elif kind == "remove_exchange":
                idx = _find(ps["exchanges"], "exchange_id", op["exchange_id"])
                ps["exchanges"].pop(idx)
            elif kind == "update_parameter":
                idx = _find(ps["parameters"], "param_id", op["param_id"])
                ps["parameters"][idx]["value"] = float(op["value"])
                if op.get("data_status"):
                    ps["parameters"][idx]["data_status"] = op["data_status"]
            elif kind == "add_scenario":
                sc = Scenario.model_validate(op["scenario"])
                if any(s["scenario_id"] == sc.scenario_id for s in p["scenarios"]):
                    raise PatchError(f"Scenario '{sc.scenario_id}' already exists")
                p["scenarios"].append(sc.model_dump(mode="json"))
            elif kind == "update_scenario":
                idx = _find(p["scenarios"], "scenario_id", op["scenario_id"])
                p["scenarios"][idx] = Scenario.model_validate(_deep_merge(p["scenarios"][idx], op.get("changes") or {})).model_dump(mode="json")
            elif kind == "remove_scenario":
                if op["scenario_id"] == p["baseline_scenario_id"]:
                    raise PatchError("The baseline scenario cannot be removed")
                p["scenarios"].pop(_find(p["scenarios"], "scenario_id", op["scenario_id"]))
            elif kind == "set_baseline_scenario":
                _find(p["scenarios"], "scenario_id", op["scenario_id"])
                p["baseline_scenario_id"] = op["scenario_id"]
            elif kind == "update_scope":
                allowed = {"name", "application", "functional_unit", "reference_flow", "boundary", "declared_masses", "notes",
                           "representative_system_notes", "factory_location", "cell_format"}
                bad = set(op.get("changes", {})) - allowed
                if bad:
                    raise PatchError(f"Fields not editable through update_scope: {sorted(bad)}")
                p["product_system"] = ps = _deep_merge(ps, op["changes"])
            elif kind == "import_exchanges":
                mode = op.get("mode", "append")
                new = op["exchanges"]
                if mode == "replace":
                    ps["exchanges"] = list(new)
                else:
                    existing = {e["exchange_id"] for e in ps["exchanges"]}
                    clash = [e["exchange_id"] for e in new if e["exchange_id"] in existing]
                    if clash:
                        raise PatchError(f"Imported exchange ids already exist: {clash}")
                    ps["exchanges"].extend(new)
            else:
                raise PatchError(f"Unknown operation '{kind}'")
        except KeyError as exc:
            raise PatchError(f"Operation {i} ({kind}) is missing field {exc}") from exc
        except ValidationError as exc:
            raise PatchError(f"Operation {i} ({kind}) is invalid",
                             [{"loc": ".".join(str(x) for x in e["loc"]), "msg": e["msg"]} for e in exc.errors()]) from exc
    validate_payload(p)
    return p
