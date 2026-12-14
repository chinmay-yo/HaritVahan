"""Integration tests for P0 journeys through the API (Journeys A–E) and data-integrity guarantees."""
import io
import json
import sqlite3
import zipfile
from pathlib import Path

import pytest

TEMPLATE = (Path(__file__).resolve().parents[2] / "data" / "schemas" / "inventory_import_template.csv").read_bytes()


def test_journey_a_create_edit_calculate_reproduce(api):
    st = api.post("/api/v1/studies", json={"title": "Journey A study", "template_ids": ["TPL-BASELINE", "TPL-DOMESTIC-CELLS"]})
    assert st.status_code == 201
    sid, v1 = st.json()["study_id"], st.json()["current_version_id"]
    r1 = api.post(f"/api/v1/studies/{sid}/calculate", json={}).json()
    again = api.post(f"/api/v1/studies/{sid}/calculate", json={}).json()
    assert again["run_id"] == r1["run_id"] and again["input_hash"] == r1["input_hash"]  # same inputs → same snapshot
    nv = api.post(f"/api/v1/studies/{sid}/versions", json={"base_version_id": v1, "note": "longer sea leg",
                                                           "ops": [{"op": "update_parameter", "param_id": "sea_distance_km", "value": 7000}]})
    assert nv.status_code == 201
    r2 = api.post(f"/api/v1/studies/{sid}/calculate", json={}).json()
    assert r2["version_id"] != r1["version_id"] and r2["run_id"] != r1["run_id"]
    assert r2["result"]["total"]["value"] > r1["result"]["total"]["value"]
    old = api.get(f"/api/v1/runs/{r1['run_id']}").json()
    assert old["result"]["total"]["value"] == r1["result"]["total"]["value"]  # prior result not overwritten
    stale = api.post(f"/api/v1/studies/{sid}/versions", json={"base_version_id": v1, "ops": [{"op": "update_parameter", "param_id": "sea_distance_km", "value": 1}]})
    assert stale.status_code == 409
    diff = api.get(f"/api/v1/studies/{sid}/versions/{nv.json()['version_id']}/diff", params={"against": v1}).json()
    assert any(c["kind"] == "PARAMETER_CHANGED" and c["id"] == "sea_distance_km" for c in diff["changes"])


def test_journey_b_scenario_delta_is_explained(api):
    c = api.post("/api/v1/studies/ST-LFP-CASE/compare", json={"scenario_a": "SC-BASELINE", "scenario_b": "SC-DOMESTIC-CELLS"}).json()
    assert c["comparability"]["comparable"]
    assert c["deltas"]["reconciles"]
    keys = {(x["kind"], x["key"]) for x in c["changed_variables"]["changes"]}
    assert ("SETTING", "cell_origin") in keys
    assert {r["exchange_id"] for r in c["deltas"]["by_exchange"]} >= {"X13", "X14"}


def test_made_in_india_pathway_is_explained_and_guarded(api):
    c = api.post("/api/v1/studies/ST-LFP-CASE/compare", json={"scenario_a": "SC-DOMESTIC-CELLS", "scenario_b": "SC-MADE-IN-INDIA"}).json()
    assert c["comparability"]["comparable"] and c["deltas"]["reconciles"]
    assert ("SETTING", "material_sourcing") in {(x["kind"], x["key"]) for x in c["changed_variables"]["changes"]}
    assert {r["exchange_id"] for r in c["deltas"]["by_exchange"]} >= {"X06", "X27", "X12", "X29"}
    res = api.post("/api/v1/studies/ST-LFP-CASE/calculate", json={"scenario_id": "SC-MADE-IN-INDIA"}).json()["result"]
    origin = {b["key"]: b["share"] for b in res["contributions"]["by_factor_origin"]}
    assert origin["INDIAN_PRIMARY"] > 0.4 and res["factor_origin_method"]
    x27 = api.get("/api/v1/studies/ST-LFP-CASE/exchanges/X27").json()["exchange"]
    assert x27["provenance_class"] == "INDIAN_ADAPTED" and x27["adaptation"]["references"]
    st = api.get("/api/v1/studies/ST-LFP-CASE").json()
    bad = {"scenario_id": "SC-BAD-MIX", "name": "Imported cells with Indian materials",
           "settings": {"cell_origin": "IMPORTED_CHINA", "material_sourcing": "INDIA_LOCALISED"}}
    r = api.post("/api/v1/studies/ST-LFP-CASE/versions", json={"base_version_id": st["current_version_id"], "ops": [{"op": "add_scenario", "scenario": bad}]})
    assert r.status_code == 400 and "cells made in India" in r.text


def test_journey_c_exchange_is_not_a_black_box(api):
    d = api.get("/api/v1/studies/ST-LFP-CASE/exchanges/X06").json()
    e = d["exchange"]
    assert e["quantity"]["original_value"] == 726.0 and e["quantity"]["original_unit"] == "g"
    assert e["provenance_class"] == "GLOBAL_PROXY" and e["global_proxy"]["future_data_target"]
    assert d["pedigree_description"]["sigma_ln"] > 0 and d["sources"] and d["factor"]["components"][0]["source_ids"]


def test_journey_d_uncertainty_reproducible_and_separate_from_spread(api):
    j1 = api.post("/api/v1/studies/ST-LFP-CASE/montecarlo", json={"scenario_id": "SC-DOMESTIC-CELLS", "runs": 3000, "seed": 99}).json()
    j2 = api.post("/api/v1/studies/ST-LFP-CASE/montecarlo", json={"scenario_id": "SC-DOMESTIC-CELLS", "runs": 3000, "seed": 99}).json()
    assert j1["run"]["result"]["statistics"] == j2["run"]["result"]["statistics"]
    spread = api.post("/api/v1/studies/ST-LFP-CASE/spread", json={}).json()
    assert "BETWEEN" in spread["between_scenario_spread"]["label"]
    assert "within one scenario" in j1["run"]["result"]["label"].lower()


def test_journey_e_validate_and_export_reconstructable(api, tmp_path):
    v = api.get("/api/v1/studies/ST-LFP-CASE/validation").json()
    assert any(c["check_id"] == "BENCHMARK" for c in v["checks"])
    run = api.post("/api/v1/studies/ST-LFP-CASE/calculate", json={}).json()
    z = api.get("/api/v1/studies/ST-LFP-CASE/export", params={"format": "zip"})
    assert z.status_code == 200
    zipfile.ZipFile(io.BytesIO(z.content)).extractall(tmp_path)
    pkg = json.loads((tmp_path / "package.json").read_text())
    assert pkg["deterministic_result"]["total"]["value"] == run["result"]["total"]["value"]
    for fmt, ctype in (("json", "application/json"), ("csv", "application/zip"), ("html", "text/html"), ("pdf", "application/pdf"),
                       ("xlsx", "application/vnd.openxmlformats")):
        r = api.get("/api/v1/studies/ST-LFP-CASE/export", params={"format": fmt})
        assert r.status_code == 200 and r.headers["content-type"].startswith(ctype)


def test_ingestion_failure_never_overwrites_last_good(api):
    st = api.get("/api/v1/studies/ST-NMC811-VARIANT").json()
    before = st["current_version_id"]
    bad = TEMPLATE.decode().splitlines()
    data = "\n".join([bad[0], bad[1], bad[1].replace("IMP01", "IMP02").replace(",45,g,", ",-1,g,")]).encode()
    r = api.post("/api/v1/studies/ST-NMC811-VARIANT/ingest", files={"file": ("bad.csv", data, "text/csv")})
    assert r.status_code == 201 and r.json()["status"] == "PARTIAL" and r.json()["promoted_version_id"] is None
    assert api.get("/api/v1/studies/ST-NMC811-VARIANT").json()["current_version_id"] == before
    r2 = api.post("/api/v1/studies/ST-NMC811-VARIANT/ingest", files={"file": ("broken.csv", b"exchange_id\nX\n", "text/csv")})
    assert r2.json()["status"] == "FAILED"
    ok = api.post("/api/v1/studies/ST-NMC811-VARIANT/ingest", files={"file": ("good.csv", TEMPLATE, "text/csv")})
    assert ok.json()["status"] == "SUCCEEDED" and ok.json()["promoted_version_id"]
    hist = api.get("/api/v1/studies/ST-NMC811-VARIANT/ingestions").json()["ingestions"]
    assert [h["status"] for h in hist][:3] == ["SUCCEEDED", "FAILED", "PARTIAL"]


def test_immutability_enforced_in_database(api):
    db = api.app.state.db
    with pytest.raises(sqlite3.DatabaseError):
        db.execute("UPDATE runs SET headline = 0")
    with pytest.raises(sqlite3.DatabaseError):
        db.execute("DELETE FROM study_versions")


def test_annotations_and_audit(api):
    a = api.post("/api/v1/studies/ST-LFP-CASE/annotations", json={"body": "Check CAM factor vintage", "target_type": "exchange", "target_id": "X06"})
    assert a.status_code == 201
    aid = a.json()["annotation_id"]
    assert api.patch(f"/api/v1/annotations/{aid}", json={"status": "RESOLVED"}).json()["status"] == "RESOLVED"
    ev = api.get("/api/v1/studies/ST-LFP-CASE/audit").json()["events"]
    assert any(e["action"] == "ANNOTATE" for e in ev)


def test_bad_requests_are_explicit(api):
    assert api.post("/api/v1/studies/ST-LFP-CASE/calculate", json={"scenario_id": "NOPE"}).status_code == 404
    assert api.post("/api/v1/studies/ST-LFP-CASE/montecarlo", json={"runs": 5}).status_code == 400
    assert api.post("/api/v1/studies", json={"title": "x"}).status_code == 400
    assert api.get("/api/v1/studies/ST-LFP-CASE/export", params={"format": "docx"}).status_code == 400
    r = api.post("/api/v1/studies/ST-LFP-CASE/calculate", data=b"{not json", headers={"content-type": "application/json"})
    assert r.status_code == 400


def test_security_headers_and_read_only_and_token(api, monkeypatch):
    r = api.get("/api/v1/meta")
    assert r.headers["x-frame-options"] == "DENY" and "default-src 'self'" in r.headers["content-security-policy"]
    monkeypatch.setenv("HV_READ_ONLY", "1")
    assert api.post("/api/v1/studies", json={"title": "blocked study"}).status_code == 403
    assert api.post("/api/v1/studies/ST-LFP-CASE/calculate", json={}).status_code == 200  # compute stays open
    monkeypatch.delenv("HV_READ_ONLY")
    monkeypatch.setenv("HV_AUTH_TOKEN", "s3cret")
    assert api.post("/api/v1/studies", json={"title": "needs token"}).status_code == 401
    assert api.post("/api/v1/studies", json={"title": "with token"}, headers={"authorization": "Bearer s3cret"}).status_code == 201


def test_saved_template_and_search(api):
    t = api.post("/api/v1/studies/ST-LFP-CASE/templates", json={"scenario_id": "SC-LOW-CARBON-SITE", "name": "My low-carbon preset"})
    assert t.status_code == 201
    assert any(x.get("template_id") == t.json()["template_id"] for x in api.get("/api/v1/reference/templates").json()["templates"])
    res = api.get("/api/v1/search", params={"q": "CEA"}).json()["results"]
    assert any(x["type"] == "source" for x in res)


def test_filtered_inventory_subtotal_is_computed_server_side(api):
    full = api.get("/api/v1/studies/ST-LFP-CASE/inventory").json()
    assert full["filtered"] is False and full["filtered_total"] == pytest.approx(full["core_total"])
    log = api.get("/api/v1/studies/ST-LFP-CASE/inventory", params={"stage": "INBOUND_LOGISTICS"}).json()
    assert log["filtered"] is True
    assert log["filtered_total"] == pytest.approx(sum(r["value"] for r in log["rows"] if r["value"] is not None))
    assert 0 < log["filtered_share"] < 0.02
    gp = api.get("/api/v1/studies/ST-LFP-CASE/inventory", params={"provenance": "GLOBAL_PROXY"}).json()
    assert all(r["global_proxy_reason"] and r["future_data_target"] for r in gp["rows"] if r["status"] != "UNRESOLVED")


def test_resolved_scenario_exposes_override_bounds(api):
    res = api.get("/api/v1/studies/ST-LFP-CASE/scenarios/SC-BASELINE/resolved").json()
    params = {p["param_id"]: p for p in res["parameters"]}
    assert params["sea_distance_km"]["overridable"] is True
    assert params["grid_ef_gen_IN"]["overridable"] is False  # electricity parameters are set through scenario settings
    assert "min_value" in params["sea_distance_km"] and "max_value" in params["sea_distance_km"]


def test_inactive_reason_is_readable(api):
    d = api.get("/api/v1/studies/ST-LFP-CASE/exchanges/X14").json()
    assert d["status"] == "INACTIVE"
    assert d["status_reason"] == "Inactive in this scenario: applies only when cell origin = DOMESTIC_INDIA"


def test_supply_chain_reconciles_and_moves_the_cell_plant(api):
    base = api.get("/api/v1/studies/ST-LFP-CASE/supply-chain?scenario_id=SC-BASELINE")
    assert base.status_code == 200
    b = base.json()
    calc = api.post("/api/v1/studies/ST-LFP-CASE/calculate", json={"scenario_id": "SC-BASELINE"}).json()["result"]
    assert b["reconciles"] and abs(b["gate_throughput"] - calc["total"]["value"]) < 1e-9
    cell = lambda net: next(n for n in net["nodes"] if n["id"] == "HUB:cell")  # noqa: E731
    dom = api.get("/api/v1/studies/ST-LFP-CASE/supply-chain?scenario_id=SC-DOMESTIC-CELLS").json()
    assert cell(b)["region"] == "CN" and cell(dom)["region"].startswith("IN")
    assert {i["exchange_id"] for i in b["inactive"]} == {"X14", "X23", "X24", "X25", "X27", "X28", "X29", "X30", "X31", "X32"}
    # Made in India: the Indian-made cathode material and aluminium reach the Indian cell plant by road, not by sea
    mii = api.get("/api/v1/studies/ST-LFP-CASE/supply-chain?scenario_id=SC-MADE-IN-INDIA").json()
    assert mii["reconciles"] and cell(mii)["region"].startswith("IN")
    target = {n["id"]: n["target"] for n in mii["nodes"]}
    node = lambda xid: next(n for n in mii["nodes"] if n.get("exchange_id") == xid)  # noqa: E731
    assert target[node("X27")["id"]] == node("X32")["id"] and target[node("X32")["id"]] == "HUB:cell"
    assert target[node("X01")["id"]] == node("X30")["id"] and node("X30")["region"] == "INTL"
    assert {i["exchange_id"] for i in mii["inactive"]} >= {"X06", "X09", "X12", "X13", "X23", "X24"}
    assert api.get("/api/v1/studies/NOPE/supply-chain").status_code == 404


def test_inventory_validation_checks_without_side_effects(api):
    before = api.get("/api/v1/studies/ST-LFP-CASE/ingestions").json()["ingestions"]
    good = api.post("/api/v1/ingest/validate", files={"file": ("good.csv", TEMPLATE, "text/csv")})
    assert good.status_code == 200 and good.json()["status"] == "SUCCEEDED" and good.json()["stored"] is False
    assert good.json()["preview"] and good.json()["report"]["rows_valid"] == good.json()["report"]["rows_total"]
    bad = api.post("/api/v1/ingest/validate", files={"file": ("bad.csv", b"exchange_id\nX\n", "text/csv")})
    assert bad.json()["status"] == "FAILED" and bad.json()["report"]["errors"]
    assert api.post("/api/v1/ingest/validate?mode=sideways", files={"file": ("g.csv", TEMPLATE, "text/csv")}).status_code == 400
    assert api.get("/api/v1/studies/ST-LFP-CASE/ingestions").json()["ingestions"] == before


def test_cars_module_compares_explains_and_rejects_bad_settings(api):
    cat = api.get("/api/v1/vehicles").json()
    ids = [v["id"] for v in cat["vehicles"]]
    evs = [v for v in cat["vehicles"] if v["powertrain"] == "BEV" and v["origin"] == "REGISTER"]  # the team's list
    assert len(evs) <= 5 and len({v["brand"] for v in evs}) == len(evs)
    a = api.get("/api/v1/vehicles/compare", params={"runs": 2000, "seed": 1}).json()
    b = api.get("/api/v1/vehicles/compare", params={"runs": 2000, "seed": 1}).json()
    assert a == b  # same settings, same answer
    assert a["settings"]["grid"] == "today" and a["settings"]["lifetime_km"] == 150000
    solar = api.get("/api/v1/vehicles/compare", params={"grid": "solar", "runs": 2000, "seed": 1}).json()
    by = lambda r: {v["id"]: v["per_km"]["total"] for v in r["vehicles"]}  # noqa: E731
    for v in evs:
        assert by(solar)[v["id"]] < by(a)[v["id"]]
    # every number shown for a car resolves to a register entry
    srcs = {s["source_id"] for s in api.get("/api/v1/reference/sources").json()["sources"]}
    det = api.get(f"/api/v1/vehicles/{ids[0]}").json()
    for s in det["specs"]:
        assert set(s["source_ids"]) <= srcs
    for m in det["material_factors"]:
        assert set(m["source_ids"]) <= srcs
    assert api.get("/api/v1/vehicles/no-such-car").status_code == 404
    assert api.get("/api/v1/vehicles/no-such-car/network").status_code == 404
    assert api.get("/api/v1/vehicles/compare", params={"grid": "moon"}).status_code == 400
    assert api.get("/api/v1/vehicles/compare", params={"lifetime_km": 5}).status_code == 400
    assert api.get("/api/v1/vehicles/compare", params={"runs": "lots"}).status_code == 400
    # the studies are untouched by the cars module
    before = api.get("/api/v1/studies").json()
    api.get(f"/api/v1/vehicles/{ids[-1]}/network", params={"grid": "decarbonising", "lifetime_km": 250000})
    assert api.get("/api/v1/studies").json() == before
