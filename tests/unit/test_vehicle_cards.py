"""Car cards (ADR-0015): a card becomes a model entry with every figure traced to a source, problems come back in plain words,
and an added car never changes a curated car's result."""
import pytest

from lca_core.vehicles import drafts, model as m
from tests.helpers.cards import CARDS, card


def build(c, **kw):
    ids = {v.id for v in m.vehicles()}
    names = {" ".join(x for x in (v.brand, v.model, v.variant) if x).lower() for v in m.vehicles()}
    return drafts.build(c, taken_ids=kw.get("ids", ids), taken_names=kw.get("names", names),
                        known_sources=drafts.known_register_sources(), today="2026-12-14")


@pytest.mark.parametrize("pt", list(CARDS))
def test_every_powertrain_card_builds_a_car_the_model_accepts(pt):
    b = build(card(pt))
    assert "errors" not in b, b.get("errors")
    e = b["entry"]
    assert e["powertrain"] == pt and e["added"] == {"at": "2026-12-14", "via": "workbench", "card_version": 1}
    # every value the car cites is stored with it, with its unit and where it appears
    keys = {(v["source_id"], v["key"]) for v in b["values"]}
    for v in b["values"]:
        assert v["locator"] and v["unit"] and isinstance(v["value"], float)
    for rec in (e["kerb_kg"], e["claimed"]):
        assert (rec["source"], rec["key"]) in keys
    # new sources start pending review and list exactly the values taken from them
    for s in b["sources"]:
        assert s["status"] == "PENDING_APPROVAL" and s["source_id"].startswith("SRC-USER-")
        assert {x["key"] for x in s["values_used"]} == {v["key"] for v in b["values"] if v["source_id"] == s["source_id"]}
    pv = m.preview(e, b["values"], "today", 150_000, "")
    assert pv["glider_ok"] and pv["of"] == len(m.vehicles()) + 1
    assert pv["vehicle"]["origin"] == "USER" and pv["vehicle"]["per_km"]["total"] > 0
    for s in pv["specs"]:
        assert s["provenance_class"] in ("INDIAN_PRIMARY", "INDIAN_ADAPTED", "GLOBAL_PROXY")


def test_generic_parts_come_from_the_assumptions_register():
    hev = build(card("HEV"))["entry"]
    assert hev["pcu_kg"]["key"] == "pcu_kg_small"  # 80 PS is under 70 kW
    assert hev["battery"]["mass_kg"]["key"] == "hev_li_pack_kg" and hev["battery"]["mass_kg"]["scale"] == pytest.approx(0.9 / 0.6)
    nimh = build(card("HEV", chemistry="NiMH"))["entry"]
    assert nimh["battery"]["mass_kg"]["key"] == "nimh_pack_kg" and nimh["battery"]["mass_kg"]["scale"] == pytest.approx(0.9 / 1.6)
    big = card("HEV")
    big["figures"]["motor_kw"] = {**big["figures"]["motor_kw"], "value": 113, "unit": "hp"}
    assert build(big)["entry"]["pcu_kg"]["key"] == "pcu_kg_large"  # 113 hp = 84 kW
    assert build(card("DIESEL"))["entry"]["gearbox_kg"]["key"] == "driveline_rwd_suv_kg"
    assert build(card("PETROL"))["entry"]["gearbox_kg"]["key"] == "gearbox_5mt_kg"
    assert build(card("CNG"))["entry"]["tyre"]["kg"]["key"] == "tyre_kg_15in"
    assert build(card("DIESEL"))["entry"]["fluids"]["key"] == "fluids_diesel_kg"


def test_units_are_converted_and_the_conversion_is_shown():
    v = m._resolve_vehicle({**build(card("HEV"))["entry"], "origin": "USER"},
                           m.overlay_from(build(card("HEV"))["values"]))
    assert v.motor_kw.value == pytest.approx(80 * 0.7355) and v.engine_l.value == pytest.approx(1.49)
    assert "x 0.7355" in v.motor_kw.derivation


def test_two_real_world_figures_give_the_mean_and_range():
    v = m._resolve_vehicle({**build(card("BEV"))["entry"], "origin": "USER"}, m.overlay_from(build(card("BEV"))["values"]))
    assert v.rw.value == pytest.approx((6.5 + 300 / 40) / 2) and (v.rw.low, v.rw.high) == pytest.approx((6.5, 7.5))
    assert v.kerb.low == pytest.approx(1450 * 0.95) and v.kerb.high == pytest.approx(1450 * 1.05)


def test_without_a_real_world_figure_the_peer_ratio_is_used_and_flagged():
    for pt, ratio in (("HEV", m.peer_ratio_other()), ("BEV", m.peer_ratio())):
        c = card(pt, real_world=[])
        b = build(c)
        assert any("No real-world figure" in w for w in b["warnings"])
        rw = b["entry"]["real_world"]
        assert rw["data_status"] == "ASSUMPTION" and "peer_ratio" in rw["central"]
        v = m._resolve_vehicle({**b["entry"], "origin": "USER"}, m.overlay_from(b["values"]))
        claimed = c["figures"]["claimed"]["value"]
        per = 1.0 if pt == "HEV" else c["figures"]["battery_kwh"]["value"]
        assert v.rw.value == pytest.approx(claimed / ratio[0] / per)
        assert v.rw.low == pytest.approx(claimed / ratio[2] / per) and v.rw.high == pytest.approx(claimed / ratio[1] / per)


def test_problems_are_reported_in_plain_words_by_step():
    b = build({"powertrain": "PETROL", "brand": "", "model": "Zip", "sources": [], "figures": {}, "tyre_size": "big"})
    by = {(e["step"], e["field"]) for e in b["errors"]}
    assert ("car", "brand") in by and ("sources", "sources") in by and ("figures", "tyre_size") in by
    assert all(e["message"][0].isupper() and e["message"].endswith(".") for e in b["errors"])
    assert build("not a card")["errors"][0]["field"] == "card"
    assert build({"powertrain": "STEAM"})["errors"][0]["field"] == "powertrain"
    c = card("BEV")
    c["figures"]["kerb_kg"]["value"] = 90  # 90 kg is not a car
    c["figures"]["battery_kwh"]["unit"] = "Ah"
    c["figures"]["claimed"]["source"] = "S9"
    c["figures"]["motor_kw"]["where"] = ""
    errs = {e["field"]: e["message"] for e in build(c)["errors"]}
    assert "outside the plausible range" in errs["figures.kerb_kg"]
    assert "give it in kWh" in errs["figures.battery_kwh"]
    assert "pick its source" in errs["figures.claimed"]
    assert "say where in the source" in errs["figures.motor_kw"]
    c = card("BEV")
    c["sources"][1] = {"ref": "S2", "title": "", "publisher": "x", "year": 1800, "kind": "rumour"}
    assert "Source S2: add a title, who published it, the year and what kind of document it is." in [e["message"] for e in build(c)["errors"]]


def test_names_ids_and_ranges_are_guarded():
    names = {"testmake volt one 40 kwh"}
    assert build(card("BEV"), names=names)["errors"][0]["field"] == "model"
    b = build(card("BEV"), ids={v.id for v in m.vehicles()} | {"testmake-volt-one-40-kwh"})
    assert b["vehicle_id"] == "testmake-volt-one-40-kwh-2"
    c = card("PETROL")
    c["figures"]["kerb_kg"].update(low=700, high=960)
    assert "within 15%" in build(c)["errors"][0]["message"]
    c["figures"]["kerb_kg"].update(low=950, high=960)
    assert "with the figure between them" in build(c)["errors"][0]["message"]
    c = card("BEV")
    c["real_world"] = [{"value": 14, "unit": "km/kWh", "source": "S2", "where": "Efficiency box"}]
    assert "outside the plausible range" in build(c)["errors"][0]["message"]
    c["real_world"] = [{"value": 11.5, "unit": "km/kWh", "source": "S2", "where": "Efficiency box"}]
    assert any("better than the claimed" in w for w in build(c)["warnings"])


def test_a_figure_can_cite_a_source_already_in_the_register():
    c = card("HEV")
    c["sources"] = [{"ref": "R1", "existing": "SRC-AUTOCAR-HYBRID-TESTS"}, dict(CARDS["HEV"]["sources"][0])]
    c["real_world"] = [{"value": 19.5, "unit": "km/l", "source": "R1", "where": "Hybrid comparison table"}]
    b = build(c)
    assert "errors" not in b
    assert b["entry"]["real_world"]["central"]["source"] == "SRC-AUTOCAR-HYBRID-TESTS"
    assert b["entry"]["real_world"]["provenance_class"] == "INDIAN_PRIMARY"
    assert [s["source_id"] for s in b["sources"]] == ["SRC-USER-TESTMAKE-HYBRA-1"]  # only the new document is stored
    c["sources"][0]["existing"] = "SRC-NOT-THERE"
    assert "not in the source register" in build(c)["errors"][0]["message"]
    unused = card("BEV")
    unused["sources"].append({"ref": "S3", "title": "Brochure", "publisher": "Testmake India", "year": 2026, "kind": "manufacturer"})
    b = build(unused)
    assert any("S3" in w and "not be stored" in w for w in b["warnings"]) and len(b["sources"]) == 2


def test_adding_a_car_never_changes_a_curated_cars_result():
    b = build(card("BEV"))
    extra = m.make_extra([b["entry"]], b["values"])
    plain = m.compare("today", 150_000, 2000, 7)
    added = m.compare("today", 150_000, 2000, 7, extra)
    rows = {r["id"]: r for r in added["vehicles"]}
    assert len(added["vehicles"]) == len(plain["vehicles"]) + 1 and rows[b["vehicle_id"]]["origin"] == "USER"
    for r in plain["vehicles"]:
        assert rows[r["id"]]["per_km"] == r["per_km"] and rows[r["id"]]["uncertainty"] == r["uncertainty"]
    again = m.compare("today", 150_000, 2000, 7, extra)
    assert {r["id"]: r["uncertainty"] for r in again["vehicles"]} == {r["id"]: r["uncertainty"] for r in added["vehicles"]}
    assert all(c["status"] == "PASS" for c in m.checks(extra))


def test_the_blank_card_and_template_cover_every_powertrain():
    t = drafts.template()
    assert [p["id"] for p in t["powertrains"]] == list(CARDS)
    for pt, blank in t["blank_cards"].items():
        assert blank["powertrain"] == pt and blank["figures"]["claimed"]["unit"] == drafts.CLAIMED_UNIT[pt]
        errs = build(blank)["errors"]
        assert {e["step"] for e in errs} <= {"car", "sources", "figures"} and errs


def test_the_web_tests_use_the_current_template():
    """apps/web/src/modules/cars/cardTemplate.fixture.json is the template the web unit tests run against."""
    import json
    from pathlib import Path
    fixture = json.loads((Path(__file__).resolve().parents[2] / "apps/web/src/modules/cars/cardTemplate.fixture.json").read_text())
    current = drafts.template()
    for c in current["blank_cards"].values():
        for s in c["sources"]:
            s["year"] = 2026
    assert fixture == json.loads(json.dumps(current)), "Regenerate the fixture from lca_core.vehicles.drafts.template()"
