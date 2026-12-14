"""Cars module (ADR-0014): traceability of every input, mass balance, reconciliation, hand checks and honesty rules."""
import json
import math

import numpy as np
import pytest

from lca_core import reference
from lca_core import vehicles as V
from lca_core.calculation import calculate
from lca_core.scenarios import resolve as resolve_inventory, scenario_from_template
from lca_core.vehicles import model as M
from lca_core.vehicles.data import VehicleDataError, register_value, resolve

GRIDS = ("today", "decarbonising", "solar")


def _walk(obj, path=""):
    """Every recipe dict inside vehicles.json, with its JSON path."""
    if isinstance(obj, dict):
        if "source" in obj or "literal" in obj or "factor_ref" in obj or "eol_ref" in obj:
            yield path, obj
        for k, v in obj.items():
            yield from _walk(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from _walk(v, f"{path}[{i}]")


def test_every_vehicle_number_points_into_the_source_register():
    ds = reference.vehicles()
    reg = reference.sources()
    n = 0
    for path, spec in _walk(ds):
        if "source" in spec:
            assert spec["source"] in reg, path
            register_value(spec["source"], spec["key"])  # raises if the key is missing
            n += 1
        elif "literal" in spec:
            # literals are only range bounds, never central values
            assert spec["literal"] is True, path
            assert path.endswith((".low", ".high")), f"literal outside a range bound at {path}"
        elif "factor_ref" in spec:
            assert spec["factor_ref"].split(":")[0] in reference.factors(), path
    assert n > 80
    raw = json.dumps(ds)
    for sid in {s for s in __import__("re").findall(r'"(SRC-[A-Z0-9-]+)"', raw)}:
        assert sid in reg, sid


def test_bare_numbers_and_unflagged_literals_are_rejected():
    with pytest.raises(VehicleDataError):
        resolve({"value": 3, "literal": True, "data_status": "SOURCED"})
    with pytest.raises(VehicleDataError):
        resolve({"source": "SRC-NOPE", "key": "x"})
    with pytest.raises(VehicleDataError):
        resolve({"source": "SRC-MARUTI-SWIFT", "key": "not_a_key"})


def test_selection_follows_the_brief():
    vs = V.vehicles()
    evs = [v for v in vs if v.powertrain == "BEV"]
    assert 1 <= len(evs) <= 5
    assert len({v.brand for v in evs}) == len(evs), "EVs must come from different brands"
    kinds = {v.powertrain for v in vs}
    assert {"PETROL", "DIESEL", "CNG", "HEV"} <= kinds
    for v in vs:
        assert v.selection["value"] > 0 and v.selection["source_id"]


@pytest.mark.parametrize("vid", [v.id for v in V.vehicles()])
def test_component_masses_add_up_to_the_kerb_weight(vid):
    v = V.vehicle(vid)
    P = V.central_parameters()
    comps = M.component_masses(v, P)
    assert sum(c["mass"] for c in comps.values()) == pytest.approx(v.kerb.value, rel=1e-12)
    for cid, c in comps.items():
        mats = M.component_materials(v, cid, c)
        assert sum(mats.values()) == pytest.approx(c["mass"], rel=1e-9)
        assert all(m >= 0 for m in mats.values())
    tpl = reference.vehicles()["component_templates"]
    for name, t in tpl.items():
        assert sum(t["materials"].values()) == pytest.approx(1.0, abs=1e-9), name
    assert sum(reference.vehicles()["glider_split"].values()) == pytest.approx(1.0, abs=1e-9)


@pytest.mark.parametrize("grid", GRIDS)
def test_phases_reconcile_and_per_km_matches_lifetime(grid):
    for v in V.vehicles():
        r = M.vehicle_result(v, grid, 150_000)
        pk, lk = r["per_km"], r["lifetime_kg"]
        assert pk["battery"] + pk["vehicle"] + pk["use"] + pk["maintenance"] == pytest.approx(pk["total"], rel=1e-12)
        assert lk["production"] + lk["use"] + lk["maintenance"] == pytest.approx(lk["total"], rel=1e-12)
        assert pk["total"] * 150 == pytest.approx(lk["total"], rel=1e-12)
        assert sum(c["kg_co2e"] for c in r["components"]) + lk["assembly"] == pytest.approx(lk["production"], rel=1e-12)
        assert sum(r["use_detail"]["parts_g_per_km"].values()) == pytest.approx(pk["use"], rel=1e-12)


@pytest.mark.parametrize("grid", GRIDS)
def test_network_gate_equals_the_lifetime_total(grid):
    for v in V.vehicles():
        net = V.network(v.id, grid, 150_000)
        assert net["reconciles"]
        assert net["gate_throughput"] == pytest.approx(M.vehicle_result(v, grid, 150_000)["lifetime_kg"]["total"], rel=1e-12)
        ids = {n["id"] for n in net["nodes"]}
        gates = [n for n in net["nodes"] if n["kind"] == "gate"]
        assert len(gates) == 1 and gates[0]["target"] is None
        for n in net["nodes"]:
            assert n["target"] is None or n["target"] in ids
            assert n["value"] is None or n["value"] >= 0
        if v.powertrain != "BEV":
            assert not any(n["id"].startswith(("U:charging", "U:grid")) for n in net["nodes"])


def test_use_phase_matches_a_hand_calculation():
    P = V.central_parameters()
    w = V.vehicle("mg-windsor-ev")
    grid = M.grid_today()["factor"]
    expected = (1 / w.rw.value) / P["eta"] * grid * 1000
    assert M.vehicle_result(w, "today", 150_000)["per_km"]["use"] == pytest.approx(expected, rel=1e-12)
    # E20 petrol: 80% fossil petrol + 20% ethanol by volume, IPCC CO2 and CH4/N2O, WTT and ethanol life cycle
    f = M.fuels()
    petrol_mj = 0.8 * 0.745 * 44.3
    eth_mj = 0.2 * 0.789 * 27.0
    per_l = petrol_mj * 0.0693 + (petrol_mj + eth_mj) * (3.8 * 29.8 + 5.7 * 273) / 1e6 + petrol_mj * 0.0193 + eth_mj * 0.040
    assert f["petrol"]["fossil_mj"] == pytest.approx(petrol_mj)
    s = V.vehicle("maruti-swift-petrol")
    assert M.vehicle_result(s, "today", 150_000)["per_km"]["use"] == pytest.approx(per_l / s.rw.value * 1000, rel=1e-9)
    assert per_l == pytest.approx(2.561, abs=0.002)


def test_grid_scenarios_only_move_the_electric_cars():
    for v in V.vehicles():
        t, d, s = (M.vehicle_result(v, g, 150_000)["per_km"]["total"] for g in GRIDS)
        if v.powertrain == "BEV":
            assert s < d < t
        else:
            assert t == pytest.approx(d) == pytest.approx(s)


def test_longer_life_spreads_production_thinner():
    for v in V.vehicles():
        a = M.vehicle_result(v, "today", 100_000)["per_km"]
        b = M.vehicle_result(v, "today", 250_000)["per_km"]
        assert b["battery"] + b["vehicle"] < a["battery"] + a["vehicle"]
        assert b["use"] == pytest.approx(a["use"], rel=1e-12)


def test_breakeven_is_where_the_cumulative_curves_cross():
    P = V.central_parameters()
    w, sc = V.vehicle("mg-windsor-ev"), V.vehicle("mahindra-scorpio-n-diesel")
    km = M.breakeven_km(w, sc, P, "today", 150_000)
    assert km is not None and 0 < km < 50_000
    ca = M.cumulative_curve(w, P, "today", 150_000, np.array([km]))[0]
    cb = M.cumulative_curve(sc, P, "today", 150_000, np.array([km]))[0]
    assert ca == pytest.approx(cb, rel=2e-3)
    # an EV that never pays back within 600,000 km returns None rather than a made-up number
    hy = V.vehicle("toyota-hyryder-hybrid")
    assert M.breakeven_km(V.vehicle("mahindra-xev-9e-59"), hy, P, "today", 150_000) is None


def test_cumulative_curve_starts_at_production_and_ends_at_the_lifetime_total():
    P = V.central_parameters()
    for v in V.vehicles():
        r = M.vehicle_result(v, "decarbonising", 150_000)
        c = M.cumulative_curve(v, P, "decarbonising", 150_000, np.array([0.0, 150_000.0]))
        assert c[0] == pytest.approx(r["lifetime_kg"]["production"], rel=1e-12)
        assert c[1] == pytest.approx(r["lifetime_kg"]["total"], rel=1e-9)


def test_recyclability_index_is_a_mass_ratio_out_of_ten():
    P = V.central_parameters()
    for v in V.vehicles():
        e = V.end_of_life(v, P)
        assert 0 < e["index"] < 10
        assert e["recovered_kg"] + e["lost_kg"] == pytest.approx(v.kerb.value, rel=1e-9)
        assert sum(r["mass_kg"] for r in e["by_material"]) == pytest.approx(v.kerb.value, rel=1e-9)
        assert e["credit_kg"] >= 0
        for r in e["by_material"]:
            assert 0 <= r["recovery_rate"] <= 1
    # the traction battery uses the BWMR 2026-27 minimum recovery
    assert M.materials()["traction_battery"]["recovery"].value == pytest.approx(0.90)


def test_monte_carlo_is_reproducible_and_brackets_the_central_value():
    a = M.monte_carlo("today", 150_000, runs=4000, seed=7)
    b = M.monte_carlo("today", 150_000, runs=4000, seed=7)
    c = M.monte_carlo("today", 150_000, runs=4000, seed=8)
    assert a["statistics"] == b["statistics"]
    assert a["statistics"] != c["statistics"]
    for v in V.vehicles():
        s = a["statistics"][v.id]
        assert s["p5"] <= s["p50"] <= s["p95"]
        central = M.vehicle_result(v, "today", 150_000)["per_km"]["total"]
        assert s["p5"] <= central <= s["p95"], v.id
    assert len(a["pairs"]) == 5 * 5
    for p in a["pairs"]:
        assert 0.0 <= p["p_ev_lower"] <= 1.0


def test_pack_factors_come_from_the_workbench_engine():
    pk = M.pack_factors()
    for chem, psid in (("LFP", "PS-LFP-E2W3W-PACK"), ("NMC811", "PS-NMC811-E2W3W-PACK")):
        det = calculate(resolve_inventory(reference.case_study(psid), scenario_from_template("TPL-BASELINE")))["total"]["value"]
        assert pk[chem]["value"] == pytest.approx(det, rel=1e-12)
        assert pk[chem]["low"] <= det <= pk[chem]["high"]


def test_peer_ratio_estimate_for_the_untested_ev():
    mean, lo, hi = M.peer_ratio()
    assert lo <= mean <= hi
    vf = V.vehicle("vinfast-vf6-earth")
    assert vf.rw.value == pytest.approx(vf.claimed.value / mean / vf.battery_kwh.value, rel=1e-12)
    assert vf.rw.data_status == "ASSUMPTION"
    assert vf.rw.low < vf.rw.value < vf.rw.high


def test_mean_decline_factor():
    assert M.mean_decline_factor(0.0, 12.5) == pytest.approx(1.0)
    k = -math.log(1 - 0.034)
    assert M.mean_decline_factor(0.034, 12.5) == pytest.approx((1 - math.exp(-k * 12.5)) / (k * 12.5), rel=1e-12)
    assert 0.75 < M.mean_decline_factor(0.034, 12.5) < 0.85


def test_bad_settings_are_rejected():
    with pytest.raises(V.VehicleModelError):
        V.compare("tomorrow", 150_000)
    with pytest.raises(V.VehicleModelError):
        V.compare("today", 10_000)
    with pytest.raises(V.VehicleModelError):
        V.compare("today", 150_000, runs=10)
    with pytest.raises(KeyError):
        V.vehicle("no-such-car")


def test_plausibility_checks_pass():
    checks = {c["id"]: c for c in M.checks()}
    assert checks["CAR-RECONCILE"]["status"] == "PASS"
    assert checks["CAR-GLIDER"]["status"] == "PASS"
    assert checks["CAR-COMPOSITION"]["status"] == "PASS"


def test_compare_payload_is_complete_and_labelled():
    r = V.compare("today", 150_000, runs=2000, seed=3)
    assert "not verified" in r["statement"]
    assert len(r["vehicles"]) == 10
    assert set(r["curves"]["series"]) == {v.id for v in V.vehicles()}
    for row in r["vehicles"]:
        assert row["uncertainty"]["p5"] <= row["uncertainty"]["p95"]
        assert row["use_detail"]["consumption"]["source_ids"]
    assert r["grid"]["factor_kg_per_kwh"] == pytest.approx(M.grid_today()["factor"])
    assert all(p["breakeven_km"] is None or p["breakeven_km"] >= 0 for p in r["pairs"])


def test_every_resolved_value_carries_a_provenance_class():
    """Values shown with a provenance badge must never fall back to 'unresolved' for want of a label."""
    missing = []

    def walk(o, path):
        if isinstance(o, dict):
            if "provenance_class" in o and "data_status" in o and "value" in o and o["provenance_class"] is None:
                missing.append(path)
            for k, x in o.items():
                walk(x, f"{path}.{k}")
        elif isinstance(o, list):
            for i, x in enumerate(o):
                walk(x, f"{path}[{i}]")

    for vid in [x["id"] for x in V.list_vehicles()["vehicles"]]:
        walk(V.vehicle_detail(vid, "today", 150_000), vid)
    walk(V.compare("today", 150_000), "compare")
    assert missing == []
