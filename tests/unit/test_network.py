"""Supply-chain network view model (ADR-0013): structure, reconciliation and honesty rules."""
import pytest

from lca_core import reference
from lca_core.calculation import calculate
from lca_core.reporting.network import build_supply_chain, freight_cargo, freight_mode, freight_route
from lca_core.scenarios import resolve
from lca_core.study import seed_payload

CASES = [("PS-LFP-E2W3W-PACK", "TPL-BASELINE"), ("PS-LFP-E2W3W-PACK", "TPL-DOMESTIC-CELLS"), ("PS-LFP-E2W3W-PACK", "TPL-CEA-V21"),
         ("PS-NMC811-E2W3W-PACK", "TPL-BASELINE"), ("PS-NMC811-E2W3W-PACK", "TPL-DOMESTIC-CELLS"),
         ("PS-E2W-POWERTRAIN-SYNTH", "TPL-BASELINE")]


def _network(psid: str, tid: str):
    from lca_core.domain.models import ProductSystem, Scenario
    payload = seed_payload(reference.case_study_raw(psid), ["TPL-BASELINE", tid] if tid != "TPL-BASELINE" else ["TPL-BASELINE"])
    ps = ProductSystem.model_validate(payload["product_system"])
    sc = next(Scenario.model_validate(s) for s in payload["scenarios"] if s["template_id"] == tid)
    inv = resolve(ps, sc)
    res = calculate(inv)
    return inv, res, build_supply_chain(inv, res)


@pytest.mark.parametrize("psid,tid", CASES)
def test_gate_reconciles_to_the_core_total(psid, tid):
    _, res, net = _network(psid, tid)
    assert net["reconciles"]
    assert net["gate_throughput"] == pytest.approx(res["total"]["value"], rel=1e-12)


@pytest.mark.parametrize("psid,tid", CASES)
def test_every_exchange_appears_once_or_is_listed_inactive(psid, tid):
    inv, _, net = _network(psid, tid)
    node_ids = [n["exchange_id"] for n in net["nodes"] if n["exchange_id"]]
    assert len(node_ids) == len(set(node_ids))
    inactive = {i["exchange_id"] for i in net["inactive"]}
    for re_ in inv.exchanges:
        if re_.status == "INACTIVE":
            assert re_.exchange_id in inactive and re_.exchange_id not in node_ids
        else:
            assert re_.exchange_id in node_ids


@pytest.mark.parametrize("psid,tid", CASES)
def test_network_is_an_in_tree_rooted_at_the_gate(psid, tid):
    _, _, net = _network(psid, tid)
    targets = {}
    for e in net["edges"]:
        assert e["source"] not in targets, "a node may have only one downstream node"
        targets[e["source"]] = e["target"]
    ids = {n["id"] for n in net["nodes"]}
    assert set(targets) == ids - {"GATE"}
    for start in ids:
        seen, cur = set(), start
        while cur != "GATE":
            assert cur not in seen, "cycle"
            seen.add(cur)
            cur = targets[cur]


@pytest.mark.parametrize("psid,tid", CASES)
def test_link_value_is_the_throughput_of_its_source(psid, tid):
    _, _, net = _network(psid, tid)
    thr = {n["id"]: n["throughput"] for n in net["nodes"]}
    for e in net["edges"]:
        assert e["value"] == pytest.approx(thr[e["source"]], abs=1e-12)


def test_ghost_nodes_carry_no_value_and_are_never_zero():
    _, _, net = _network("PS-LFP-E2W3W-PACK", "TPL-BASELINE")
    ghosts = {n["id"]: n for n in net["nodes"] if n["status"] in ("EXCLUDED", "UNRESOLVED")}
    assert {"X04", "X08", "X18", "X19", "X20"} <= set(ghosts)
    assert all(n["value"] is None and n["reason"] for n in ghosts.values())
    assert all(e["ghost"] for e in net["edges"] if e["source"] in ghosts)


def test_cell_plant_follows_the_electricity_that_powers_it():
    _, _, imported = _network("PS-LFP-E2W3W-PACK", "TPL-BASELINE")
    _, _, domestic = _network("PS-LFP-E2W3W-PACK", "TPL-DOMESTIC-CELLS")
    hub = lambda net: next(n for n in net["nodes"] if n["id"] == "HUB:cell")  # noqa: E731
    assert hub(imported)["region"] == "CN"
    assert hub(domestic)["region"].startswith("IN")


def test_freight_legs_follow_shipping_order():
    _, _, net = _network("PS-LFP-E2W3W-PACK", "TPL-BASELINE")
    target = {e["source"]: e["target"] for e in net["edges"]}
    assert target["HUB:cell"] == "X21" and target["X21"] == "X22" and target["X22"] == "HUB:pack"
    _, _, dom = _network("PS-LFP-E2W3W-PACK", "TPL-DOMESTIC-CELLS")
    t2 = {e["source"]: e["target"] for e in dom["edges"]}
    assert t2["X01"] == "X23" and t2["X23"] == "X24" and t2["X24"] == "HUB:cell" and t2["HUB:cell"] == "X25"


def test_powertrain_has_sub_assemblies_feeding_the_assembly():
    _, _, net = _network("PS-E2W-POWERTRAIN-SYNTH", "TPL-BASELINE")
    hubs = {n["id"] for n in net["nodes"] if n["kind"] == "hub"}
    assert {"HUB:assembly", "HUB:motor", "HUB:controller", "HUB:charger", "HUB:dcdc"} <= hubs


def test_freight_helpers():
    assert freight_cargo("Sea freight — cells, China → Chennai") == "cells"
    assert freight_cargo("Road freight — cell materials, Chennai port → Indian cell plant") == "cell_materials"
    assert freight_cargo("Road freight — pack components, domestic suppliers → pack plant") == "pack_components"
    assert freight_mode("sea_freight", "x") == "sea" and freight_mode(None, "Rail freight — cells") == "rail"
    assert freight_route("Sea freight — cells, China → Chennai") == "China → Chennai"
    assert freight_route("Electricity, cell manufacturing") is None
