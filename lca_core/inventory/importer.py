"""CSV/JSON inventory importer (P0.3/P0.4; abstract §7 'documented CSV/JSON schema').

The importer turns a known source format into canonical exchanges without discarding original fields.
It never writes anything itself: it returns an ImportReport whose status is SUCCEEDED, PARTIAL or FAILED.
Callers (the API) store the raw bytes immutably and only promote a SUCCEEDED report into a new study
version, so a failed or partial import can never overwrite the last known good inventory.
"""
from __future__ import annotations

import csv
import io
import json
from dataclasses import dataclass, field
from typing import Any

from pydantic import ValidationError

from .. import reference, units as U
from ..domain.models import Exchange

IMPORT_COLUMNS = {
    "required": ["exchange_id", "process_id", "process_name", "stage", "flow_name", "flow_category", "scope_level", "component_group",
                 "quantity_value", "quantity_unit", "geography", "source_ids", "provenance_class", "data_status"],
    "optional": ["material_key", "factor_id", "data_geography", "reference_year", "adaptation_method", "adaptation_references",
                 "global_proxy_reason", "future_data_target", "pedigree_reliability", "pedigree_completeness", "pedigree_temporal",
                 "pedigree_geographical", "pedigree_technological", "limitations", "uncertainty_kind", "uncertainty_low",
                 "uncertainty_mode", "uncertainty_high", "uncertainty_justification", "exclusion_type", "exclusion_reason",
                 "exclusion_evidence", "active_when", "notes"],
}


@dataclass
class ImportReport:
    status: str  # SUCCEEDED | PARTIAL | FAILED
    format: str
    rows_total: int
    rows_valid: int
    exchanges: list[dict] = field(default_factory=list)
    errors: list[dict] = field(default_factory=list)
    warnings: list[dict] = field(default_factory=list)
    schema_issues: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {"status": self.status, "format": self.format, "rows_total": self.rows_total, "rows_valid": self.rows_valid,
                "errors": self.errors, "warnings": self.warnings, "schema_issues": self.schema_issues,
                "exchange_ids": [e["exchange_id"] for e in self.exchanges]}


def _split(v: str | None) -> list[str]:
    return [s.strip() for s in (v or "").replace(",", ";").split(";") if s.strip()]


def _row_to_exchange(row: dict[str, str]) -> dict:
    val = float(row["quantity_value"])
    unit = row["quantity_unit"].strip()
    canonical, cunit = U.to_canonical(val, unit)
    unc_kind = (row.get("uncertainty_kind") or "LOGNORMAL_PEDIGREE").strip().upper()
    unc: dict[str, Any] = {"kind": unc_kind}
    if unc_kind == "LOGNORMAL_PEDIGREE":
        unc["basic_variance"] = 0.12 if row["flow_category"].strip().upper() == "TRANSPORT" else 0.0006
    if unc_kind in ("UNIFORM", "TRIANGULAR"):
        unc.update({"low": float(row["uncertainty_low"]), "high": float(row["uncertainty_high"]),
                    "justification": row.get("uncertainty_justification") or None})
        if unc_kind == "TRIANGULAR":
            unc["mode"] = float(row["uncertainty_mode"])
    if unc_kind == "NOT_QUANTIFIED":
        unc["reason_not_quantified"] = row.get("uncertainty_justification") or "Not quantified at import"
    e: dict[str, Any] = {
        "exchange_id": row["exchange_id"].strip(), "process_id": row["process_id"].strip(), "process_name": row["process_name"].strip(),
        "stage": row["stage"].strip().upper(), "flow_name": row["flow_name"].strip(), "flow_category": row["flow_category"].strip().upper(),
        "scope_level": row["scope_level"].strip().upper(), "component_group": row["component_group"].strip(),
        "material_key": (row.get("material_key") or "").strip() or None,
        "quantity": {"mode": "LITERAL", "original_value": val, "original_unit": unit, "conversion_method": f"unit conversion {unit} → {cunit}",
                     "conversion_factor": (canonical / val) if val else 1.0, "canonical_value": canonical, "canonical_unit": cunit, "uncertainty": unc},
        "factor_id": (row.get("factor_id") or "").strip() or None,
        "geography": row["geography"].strip(), "data_geography": (row.get("data_geography") or "").strip() or None,
        "reference_year": int(row["reference_year"]) if (row.get("reference_year") or "").strip() else None,
        "source_ids": _split(row.get("source_ids")),
        "provenance_class": row["provenance_class"].strip().upper() or None,
        "data_status": row["data_status"].strip().upper(),
        "limitations": (row.get("limitations") or "").strip() or None,
        "notes": (row.get("notes") or "").strip() or None,
    }
    if (row.get("adaptation_method") or "").strip():
        e["adaptation"] = {"method": row["adaptation_method"].strip(), "references": _split(row.get("adaptation_references"))}
    if (row.get("global_proxy_reason") or "").strip() or (row.get("future_data_target") or "").strip():
        e["global_proxy"] = {"reason": (row.get("global_proxy_reason") or "").strip(), "future_data_target": (row.get("future_data_target") or "").strip()}
    ped_keys = ["pedigree_reliability", "pedigree_completeness", "pedigree_temporal", "pedigree_geographical", "pedigree_technological"]
    if all((row.get(k) or "").strip() for k in ped_keys):
        e["pedigree"] = {k.replace("pedigree_", ""): int(row[k]) for k in ped_keys}
    if (row.get("exclusion_type") or "").strip():
        e["excluded"] = True
        e["exclusion"] = {"type": row["exclusion_type"].strip().upper(), "reason": (row.get("exclusion_reason") or "").strip(),
                          "evidence_source_ids": _split(row.get("exclusion_evidence"))}
    if (row.get("active_when") or "").strip():
        k, _, v = row["active_when"].partition("=")
        e["active_when"] = {k.strip(): v.strip()}
    return e


def _semantic_checks(ex: Exchange, idx: int) -> tuple[list[dict], list[dict]]:
    errs, warns = [], []
    if ex.quantity.uncertainty.kind.value == "LOGNORMAL_PEDIGREE" and ex.pedigree is None and ex.data_status.value != "UNRESOLVED":
        # A pedigree-based lognormal needs the five scores; otherwise the distribution would be invented.
        errs.append({"row": idx, "exchange_id": ex.exchange_id, "code": "PEDIGREE_REQUIRED",
                     "message": "Pedigree-based uncertainty needs all five pedigree scores; score them or set uncertainty_kind to NOT_QUANTIFIED with a reason"})
    reg = reference.sources()
    lib = reference.factors()
    for sid in ex.source_ids:
        if sid not in reg:
            errs.append({"row": idx, "exchange_id": ex.exchange_id, "code": "UNKNOWN_SOURCE", "message": f"Source '{sid}' is not in the source register"})
    if ex.factor_id and not ex.factor_id.startswith("ELECTRICITY:"):
        if ex.factor_id not in lib:
            errs.append({"row": idx, "exchange_id": ex.exchange_id, "code": "UNKNOWN_FACTOR", "message": f"Factor '{ex.factor_id}' not in the library"})
        else:
            try:
                U.check_factor_applies(ex.quantity.canonical_unit, lib[ex.factor_id].unit)
            except U.UnitError as exc:
                errs.append({"row": idx, "exchange_id": ex.exchange_id, "code": "UNIT_MISMATCH", "message": str(exc)})
    if ex.quantity.canonical_value is not None and ex.quantity.canonical_value < 0:
        errs.append({"row": idx, "exchange_id": ex.exchange_id, "code": "NEGATIVE_QUANTITY", "message": "Negative quantities are not allowed"})
    from ..provenance.rules import validate_exchange_provenance
    for i in validate_exchange_provenance(ex):
        (errs if i.severity == "FAIL" else warns).append({"row": idx, "exchange_id": ex.exchange_id, "code": i.code, "message": i.message})
    if ex.data_status.value == "SYNTHETIC":
        warns.append({"row": idx, "exchange_id": ex.exchange_id, "code": "SYNTHETIC", "message": "Row is labelled SYNTHETIC — never presented as measured data"})
    return errs, warns


def parse_inventory_file(filename: str, data: bytes, existing_ids: set[str] | None = None) -> ImportReport:
    name = filename.lower()
    existing_ids = existing_ids or set()
    if not data:
        return ImportReport("FAILED", "unknown", 0, 0, errors=[{"row": None, "code": "EMPTY_FILE", "message": "The uploaded file is empty"}])
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        return ImportReport("FAILED", "unknown", 0, 0, errors=[{"row": None, "code": "ENCODING", "message": "File is not valid UTF-8"}])
    raw_rows: list[dict] = []
    fmt = "csv"
    schema_issues: list[str] = []
    if name.endswith(".json"):
        fmt = "json"
        try:
            obj = json.loads(text)
        except json.JSONDecodeError as exc:
            return ImportReport("FAILED", fmt, 0, 0, errors=[{"row": None, "code": "MALFORMED_JSON", "message": str(exc)}])
        items = obj.get("exchanges") if isinstance(obj, dict) else obj
        if not isinstance(items, list):
            return ImportReport("FAILED", fmt, 0, 0, errors=[{"row": None, "code": "SCHEMA", "message": "Expected a list of exchanges or {'exchanges': [...]}"}])
        prepared = items
    elif name.endswith(".csv"):
        reader = csv.DictReader(io.StringIO(text))
        header = [h.strip() for h in (reader.fieldnames or [])]
        missing = [c for c in IMPORT_COLUMNS["required"] if c not in header]
        unknown = [c for c in header if c not in IMPORT_COLUMNS["required"] + IMPORT_COLUMNS["optional"]]
        if missing:
            return ImportReport("FAILED", fmt, 0, 0, errors=[{"row": None, "code": "MISSING_COLUMNS", "message": f"Missing required columns: {missing}"}],
                                schema_issues=[f"missing: {missing}"] + ([f"unknown: {unknown}"] if unknown else []))
        if unknown:
            schema_issues.append(f"Unknown columns ignored (possible schema drift): {unknown}")
        prepared = []
        for i, row in enumerate(reader, start=2):
            row = {(k or "").strip(): (v if v is not None else "") for k, v in row.items()}
            if None in row or any(v is None for v in row.values()):
                raw_rows.append({"_error": "malformed", "_row": i})
                prepared.append({"__malformed__": i})
                continue
            if not any((v or "").strip() for v in row.values()):
                continue
            try:
                prepared.append(_row_to_exchange(row))
            except (ValueError, KeyError, U.UnitError) as exc:
                prepared.append({"__error__": f"{type(exc).__name__}: {exc}", "__row__": i, "exchange_id": row.get("exchange_id")})
    else:
        return ImportReport("FAILED", "unknown", 0, 0, errors=[{"row": None, "code": "UNSUPPORTED_FORMAT", "message": "Only .csv and .json are accepted"}])

    errors, warnings, valid = [], [], []
    seen: set[str] = set()
    for idx, item in enumerate(prepared, start=1):
        if "__malformed__" in item:
            errors.append({"row": item["__malformed__"], "code": "MALFORMED_ROW", "message": "Row has a different number of fields than the header"})
            continue
        if "__error__" in item:
            errors.append({"row": item["__row__"], "exchange_id": item.get("exchange_id"), "code": "PARSE_ERROR", "message": item["__error__"]})
            continue
        try:
            ex = Exchange.model_validate(item)
        except ValidationError as exc:
            errors.append({"row": idx, "exchange_id": item.get("exchange_id") if isinstance(item, dict) else None, "code": "VALIDATION",
                           "message": "; ".join(f"{'.'.join(str(p) for p in er['loc'])}: {er['msg']}" for er in exc.errors()[:5])})
            continue
        if ex.exchange_id in seen or ex.exchange_id in existing_ids:
            errors.append({"row": idx, "exchange_id": ex.exchange_id, "code": "DUPLICATE_ID", "message": f"Duplicate exchange_id '{ex.exchange_id}'"})
            continue
        seen.add(ex.exchange_id)
        e2, w2 = _semantic_checks(ex, idx)
        warnings += w2
        if e2:
            errors += e2
            continue
        valid.append(ex.model_dump(mode="json", exclude_none=True))
    total = len(prepared)
    status = "SUCCEEDED" if total and not errors else ("PARTIAL" if valid else "FAILED")
    if total == 0:
        errors.append({"row": None, "code": "NO_ROWS", "message": "No data rows found (partial file?)"})
        status = "FAILED"
    return ImportReport(status, fmt, total, len(valid), valid, errors, warnings, schema_issues)
