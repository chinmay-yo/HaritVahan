"""Contract tests: live API responses validate against packages/contracts JSON Schemas."""
import json
from pathlib import Path

import jsonschema
import pytest

SCHEMAS = Path(__file__).resolve().parents[2] / "packages" / "contracts" / "schemas"


def schema(name):
    return json.loads((SCHEMAS / f"{name}.schema.json").read_text())


def test_calculate_matches_run_and_result_contracts(api):
    r = api.post("/api/v1/studies/ST-LFP-CASE/calculate", json={"scenario_id": "SC-BASELINE"})
    assert r.status_code == 200
    body = r.json()
    jsonschema.validate(body, schema("RunEnvelope"))
    jsonschema.validate(body["result"], schema("DeterministicResult"))


def test_montecarlo_job_and_result_contracts(api):
    r = api.post("/api/v1/studies/ST-LFP-CASE/montecarlo", json={"scenario_id": "SC-BASELINE", "runs": 2000, "seed": 11})
    assert r.status_code == 202
    job = r.json()
    jsonschema.validate(job, schema("Job"))
    assert job["status"] == "SUCCEEDED"
    jsonschema.validate(job["run"]["result"], schema("MonteCarloResult"))


def test_validation_and_comparison_contracts(api):
    v = api.get("/api/v1/studies/ST-LFP-CASE/validation", params={"scenario_id": "SC-BASELINE"}).json()
    jsonschema.validate(v, schema("ValidationReport"))
    c = api.post("/api/v1/studies/ST-LFP-CASE/compare", json={"scenario_a": "SC-BASELINE", "scenario_b": "SC-DOMESTIC-CELLS"}).json()
    jsonschema.validate(c, schema("Comparison"))


def test_reference_payloads_match_domain_contracts(api):
    srcs = api.get("/api/v1/reference/sources").json()["sources"]
    s_schema = schema("SourceRecord")
    for s in srcs:
        jsonschema.validate({k: v for k, v in s.items() if k != "origin"}, s_schema)
    ex = api.get("/api/v1/studies/ST-LFP-CASE/exchanges/X06").json()["exchange"]
    jsonschema.validate(ex, schema("Exchange"))


def test_contract_examples_validate():
    ex = Path(__file__).resolve().parents[2] / "packages" / "contracts" / "examples"
    jsonschema.validate(json.loads((ex / "exchange.example.json").read_text()), schema("Exchange"))
    jsonschema.validate(json.loads((ex / "scenario.example.json").read_text()), schema("Scenario"))
    jsonschema.validate(json.loads((ex / "deterministic-result.example.json").read_text()), schema("DeterministicResult"))


def test_openapi_lists_all_registered_routes(api):
    spec = api.get("/api/v1/openapi.json").json()
    assert spec["openapi"].startswith("3.1")
    assert "/api/v1/studies/{study_id}/calculate" in spec["paths"]
    assert spec["paths"]["/api/v1/studies/{study_id}/calculate"]["post"]["responses"]["200"]["content"]["application/json"]["schema"]["$ref"].endswith("RunEnvelope")


def test_supply_chain_and_inventory_validation_contracts(api):
    for scenario in ("SC-BASELINE", "SC-DOMESTIC-CELLS"):
        net = api.get(f"/api/v1/studies/ST-LFP-CASE/supply-chain?scenario_id={scenario}").json()
        jsonschema.validate(net, schema("SupplyChain"))
        assert net["reconciles"]
    tpl = api.get("/api/v1/reference/import-schema").json()["template_csv"].encode()
    v = api.post("/api/v1/ingest/validate", files={"file": ("tpl.csv", tpl, "text/csv")}).json()
    jsonschema.validate(v, schema("InventoryValidation"))


def test_vehicle_contracts(api):
    cat = api.get("/api/v1/vehicles")
    assert cat.status_code == 200
    jsonschema.validate(cat.json(), schema("VehicleCatalog"))
    cmp_ = api.get("/api/v1/vehicles/compare", params={"grid": "decarbonising", "lifetime_km": 180000, "runs": 2000, "seed": 5})
    assert cmp_.status_code == 200
    jsonschema.validate(cmp_.json(), schema("VehicleComparison"))
    vid = cat.json()["vehicles"][0]["id"]
    det = api.get(f"/api/v1/vehicles/{vid}", params={"grid": "solar"})
    jsonschema.validate(det.json(), schema("VehicleDetail"))
    net = api.get(f"/api/v1/vehicles/{vid}/network")
    jsonschema.validate(net.json(), schema("VehicleNetwork"))
    assert net.json()["reconciles"]
    spec = api.get("/api/v1/openapi.json").json()
    assert spec["paths"]["/api/v1/vehicles/compare"]["get"]["responses"]["200"]["content"]["application/json"]["schema"]["$ref"].endswith("VehicleComparison")
