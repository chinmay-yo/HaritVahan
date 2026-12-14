"""Adding a car through the API (ADR-0015): check first, then add; the car joins every view; edits are protected."""
import json
from pathlib import Path

import jsonschema

from tests.helpers.cards import card

SCHEMAS = Path(__file__).resolve().parents[2] / "packages" / "contracts" / "schemas"


def schema(name):
    return json.loads((SCHEMAS / f"{name}.schema.json").read_text())


def test_checking_a_card_previews_the_result_and_stores_nothing(api):
    before = api.get("/api/v1/vehicles").json()
    sources_before = api.get("/api/v1/reference/sources").json()
    r = api.post("/api/v1/vehicles/check", json=card("BEV"), params={"grid": "solar", "lifetime_km": 200000})
    assert r.status_code == 200
    body = r.json()
    jsonschema.validate(body, schema("VehicleCardCheck"))
    assert body["ok"] and body["vehicle_id"] == "testmake-volt-one-40-kwh" and body["preview"]["settings"] == {"grid": "solar", "lifetime_km": 200000}
    assert body["preview"]["of"] == len(before["vehicles"]) + 1
    assert api.get("/api/v1/vehicles").json() == before
    assert api.get("/api/v1/reference/sources").json() == sources_before
    bad = api.post("/api/v1/vehicles/check", json={"powertrain": "DIESEL", "brand": "Testmake"}).json()
    jsonschema.validate(bad, schema("VehicleCardCheck"))
    assert not bad["ok"] and {e["step"] for e in bad["errors"]} == {"car", "sources", "figures"}
    assert api.post("/api/v1/vehicles/check", data=b"{nope", headers={"content-type": "application/json"}).status_code == 400
    assert api.post("/api/v1/vehicles/check", json=card("BEV"), params={"grid": "moon"}).status_code == 400
    jsonschema.validate(api.get("/api/v1/vehicles/card-template").json(), schema("VehicleCardTemplate"))


def test_an_added_car_joins_every_view_and_can_be_removed(api):
    n = len(api.get("/api/v1/vehicles").json()["vehicles"])
    plain = api.get("/api/v1/vehicles/compare", params={"runs": 2000, "seed": 3}).json()
    r = api.post("/api/v1/vehicles", json=card("HEV"))
    assert r.status_code == 201, r.text
    vid = r.json()["vehicle_id"]
    assert r.json()["new_sources"] == ["SRC-USER-TESTMAKE-HYBRA-1"]
    cat = api.get("/api/v1/vehicles").json()
    jsonschema.validate(cat, schema("VehicleCatalog"))
    assert len(cat["vehicles"]) == n + 1 and cat["vehicles"][-1]["id"] == vid and cat["vehicles"][-1]["origin"] == "USER"
    cmp_ = api.get("/api/v1/vehicles/compare", params={"runs": 2000, "seed": 3}).json()
    jsonschema.validate(cmp_, schema("VehicleComparison"))
    rows = {v["id"]: v for v in cmp_["vehicles"]}
    for v in plain["vehicles"]:  # the curated cars are untouched
        assert rows[v["id"]]["per_km"] == v["per_km"] and rows[v["id"]]["uncertainty"] == v["uncertainty"]
    det = api.get(f"/api/v1/vehicles/{vid}").json()
    jsonschema.validate(det, schema("VehicleDetail"))
    assert det["origin"] == "USER" and det["selection"]["source_id"] is None
    jsonschema.validate(api.get(f"/api/v1/vehicles/{vid}/network").json(), schema("VehicleNetwork"))
    # the new source is in the register, pending review, with the values taken from it
    src = api.get("/api/v1/reference/sources/SRC-USER-TESTMAKE-HYBRA-1").json()
    assert src["status"] == "PENDING_APPROVAL" and {v["key"] for v in src["values_used"]} >= {"testmake_hybra_kerb_kg", "testmake_hybra_claimed"}
    # every number shown for the car resolves to a source in the register
    srcs = {s["source_id"] for s in api.get("/api/v1/reference/sources").json()["sources"]}
    for s in det["specs"]:
        assert set(s["source_ids"]) <= srcs
    # the same car cannot be added twice; the export round-trips
    dup = api.post("/api/v1/vehicles", json=card("HEV"))
    assert dup.status_code == 400 and dup.json()["error"]["details"]["errors"][0]["field"] == "model"
    exp = api.get(f"/api/v1/vehicles/{vid}/card").json()
    jsonschema.validate(exp, schema("VehicleCardExport"))
    assert exp["card"] == card("HEV") and exp["status"] == "ACTIVE"
    # removing it takes it out of every view; curated cars cannot be removed here
    assert api.post("/api/v1/vehicles/tata-nexon-ev-45/archive").status_code == 400
    assert api.post(f"/api/v1/vehicles/{vid}/archive").status_code == 201
    assert len(api.get("/api/v1/vehicles").json()["vehicles"]) == n
    assert api.get(f"/api/v1/vehicles/{vid}").status_code == 404
    assert api.post(f"/api/v1/vehicles/{vid}/archive").status_code == 404
    assert api.get("/api/v1/vehicles/compare", params={"runs": 2000, "seed": 3}).json() == plain
    assert api.get(f"/api/v1/vehicles/{vid}/card").json()["status"] == "ARCHIVED"
    # the exported card adds the car again, under a fresh id
    again = api.post("/api/v1/vehicles", json=exp["card"])
    assert again.status_code == 201 and again.json()["vehicle_id"] == f"{vid}-2"
    assert api.post(f"/api/v1/vehicles/{vid}-2/archive").status_code == 201


def test_adding_and_removing_cars_follow_the_edit_rules(api, monkeypatch):
    monkeypatch.setenv("HV_READ_ONLY", "1")
    assert api.post("/api/v1/vehicles", json=card("CNG")).status_code == 403
    assert api.post("/api/v1/vehicles/anything/archive").status_code == 403
    assert api.post("/api/v1/vehicles/check", json=card("CNG")).status_code == 200  # checking stays open
    monkeypatch.delenv("HV_READ_ONLY")
    monkeypatch.setenv("HV_AUTH_TOKEN", "s3cret")
    assert api.post("/api/v1/vehicles", json=card("CNG")).status_code == 401
    ok = api.post("/api/v1/vehicles", json=card("CNG"), headers={"authorization": "Bearer s3cret"})
    assert ok.status_code == 201
    assert api.post(f"/api/v1/vehicles/{ok.json()['vehicle_id']}/archive", headers={"authorization": "Bearer s3cret"}).status_code == 201
    spec = api.get("/api/v1/openapi.json").json()
    assert spec["paths"]["/api/v1/vehicles"]["post"]["security"] == [{"bearer": []}, {}]
    assert spec["paths"]["/api/v1/vehicles/check"]["post"]["responses"]["200"]["content"]["application/json"]["schema"]["$ref"].endswith("VehicleCardCheck")
