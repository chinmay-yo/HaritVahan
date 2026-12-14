#!/usr/bin/env python3
"""Generate shared JSON-Schema contracts (packages/contracts/schemas) and example payloads.

Domain-model schemas are generated from the Pydantic models (single source of truth); result-payload
schemas are maintained here. Contract tests validate live API responses against these files.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from lca_core import SCHEMA_VERSION  # noqa: E402
from lca_core.domain.models import (EmissionFactor, Exchange, Parameter, Pedigree, ProductSystem, Scenario,  # noqa: E402
                                    ScenarioSettings, SourceRecord, UncertaintySpec)

OUT = ROOT / "packages" / "contracts" / "schemas"
EX = ROOT / "packages" / "contracts" / "examples"

NUM = {"type": "number"}
STR = {"type": "string"}
SHARE_ROW = {"type": "object", "required": ["key", "value", "share"], "properties": {"key": STR, "label": STR, "value": NUM, "share": NUM}}

HAND = {
    "DeterministicResult": {
        "type": "object",
        "required": ["kind", "engine", "method", "input_hash", "product_system", "scenario", "functional_unit", "boundary", "total",
                     "contributions", "provenance_share_method", "excluded", "unresolved", "reconciliation", "warnings", "parameters_used"],
        "properties": {
            "kind": {"const": "DETERMINISTIC"},
            "engine": {"type": "object", "required": ["name", "version"], "properties": {"name": STR, "version": STR}},
            "method": {"type": "object", "required": ["id", "label", "gwp"]},
            "input_hash": {"type": "string", "pattern": "^[0-9a-f]{64}$"},
            "product_system": {"type": "object", "required": ["id", "type", "name"]},
            "scenario": {"type": "object", "required": ["id", "name", "settings"]},
            "functional_unit": {"type": "object", "required": ["description", "unit", "basis"]},
            "boundary": {"type": "object", "required": ["type", "included_stages", "excluded_stages"]},
            "total": {"type": "object", "required": ["value", "unit", "per"], "properties": {"value": NUM, "unit": {"const": "kgCO2e"}, "per": STR}},
            "cell_level_subtotal": {"type": ["number", "null"]},
            "contributions": {"type": "object",
                              "required": ["by_exchange", "by_stage", "by_material", "by_provenance", "by_factor_origin", "by_gas", "by_data_status"],
                              "properties": {
                                  "by_exchange": {"type": "array", "items": {"type": "object",
                                                                             "required": ["exchange_id", "flow_name", "stage", "provenance_class",
                                                                                          "quantity", "unit", "factor_id", "value", "components", "source_ids"]}},
                                  "by_stage": {"type": "array", "items": SHARE_ROW},
                                  "by_provenance": {"type": "array", "minItems": 3, "maxItems": 3, "items": SHARE_ROW},
                                  "by_factor_origin": {"type": "array", "minItems": 3, "maxItems": 3, "items": SHARE_ROW}}},
            "reconciliation": {"type": "object", "required": ["ok", "abs_diff", "tolerance"], "properties": {"ok": {"const": True}}},
            "eol_extension": {"type": ["object", "null"]},
            "excluded": {"type": "array"}, "unresolved": {"type": "array"}, "warnings": {"type": "array"}, "parameters_used": {"type": "array"},
        },
    },
    "MonteCarloResult": {
        "type": "object",
        "required": ["kind", "label", "settings", "input_hash", "statistics", "histogram", "sensitivity", "not_quantified"],
        "properties": {
            "kind": {"const": "MONTE_CARLO"},
            "settings": {"type": "object", "required": ["runs", "seed", "sampler"], "properties": {"runs": {"type": "integer"}, "seed": {"type": "integer"}}},
            "statistics": {"type": "object", "required": ["median", "p5", "p95", "mean", "std"]},
            "histogram": {"type": "object", "required": ["bin_edges", "counts"]},
            "sensitivity": {"type": "array", "items": {"type": "object", "required": ["input_id", "input_type", "label", "spearman_rho", "rho_squared_share"]}},
        },
    },
    "ValidationReport": {
        "type": "object", "required": ["overall", "counts", "checks", "input_hash"],
        "properties": {"overall": {"enum": ["PASS", "WARN", "FAIL"]},
                       "checks": {"type": "array", "items": {"type": "object", "required": ["check_id", "name", "status", "summary", "details", "affected"],
                                                             "properties": {"status": {"enum": ["PASS", "WARN", "FAIL", "INFO"]}}}}},
    },
    "Comparison": {
        "type": "object", "required": ["a", "b", "comparability"],
        "properties": {"comparability": {"type": "object", "required": ["comparable", "blocking", "warnings"]},
                       "deltas": {"type": ["object", "null"]}, "changed_variables": {"type": "object"}},
    },
    "RunEnvelope": {
        "type": "object", "required": ["run_id", "study_id", "version_id", "scenario_id", "kind", "input_hash", "engine_version", "method_id", "result"],
        "properties": {"result": {"type": "object"}},
    },
    "Job": {"type": "object", "required": ["job_id", "kind", "status", "progress"],
            "properties": {"status": {"enum": ["QUEUED", "RUNNING", "SUCCEEDED", "FAILED"]}, "progress": NUM}},
    "IngestionResult": {"type": "object", "required": ["ingestion_id", "artifact_id", "status", "report"],
                        "properties": {"status": {"enum": ["SUCCEEDED", "PARTIAL", "FAILED"]}}},
}


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    EX.mkdir(parents=True, exist_ok=True)
    for model in (Exchange, ProductSystem, Scenario, ScenarioSettings, SourceRecord, EmissionFactor, Parameter, Pedigree, UncertaintySpec):
        schema = model.model_json_schema()
        schema["$id"] = f"https://haritvahan.local/contracts/{SCHEMA_VERSION}/{model.__name__}.schema.json"
        schema["x-contract-version"] = SCHEMA_VERSION
        (OUT / f"{model.__name__}.schema.json").write_text(json.dumps(schema, indent=2) + "\n")
    for name, schema in HAND.items():
        schema = {"$schema": "https://json-schema.org/draft/2020-12/schema", "$id": f"https://haritvahan.local/contracts/{SCHEMA_VERSION}/{name}.schema.json",
                  "title": name, "x-contract-version": SCHEMA_VERSION, **schema}
        (OUT / f"{name}.schema.json").write_text(json.dumps(schema, indent=2) + "\n")
    # examples from the reference case study
    from lca_core import reference
    from lca_core.calculation import calculate
    from lca_core.scenarios import resolve, scenario_from_template
    ps = reference.case_study("PS-LFP-E2W3W-PACK")
    sc = scenario_from_template("TPL-BASELINE")
    ex = next(e for e in ps.exchanges if e.exchange_id == "X06")
    (EX / "exchange.example.json").write_text(json.dumps(ex.model_dump(mode="json", exclude_none=True), indent=2) + "\n")
    (EX / "scenario.example.json").write_text(json.dumps(scenario_from_template("TPL-DOMESTIC-CELLS").model_dump(mode="json"), indent=2) + "\n")
    res = calculate(resolve(ps, sc))
    res["calculated_at"] = "2026-12-13T00:00:00+00:00"
    small = {**res, "contributions": {**res["contributions"], "by_exchange": res["contributions"]["by_exchange"][:2]}}
    (EX / "deterministic-result.example.json").write_text(json.dumps(small, indent=2) + "\n")
    (ROOT / "packages" / "contracts" / "VERSION").write_text(SCHEMA_VERSION + "\n")
    print(f"contracts written to {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
