"""Indian data expansion (ADR-0016): Indian factors are derived only from register values, pack parts are Indian
Adapted in every scenario, the Made-in-India pathway swaps in India-made materials without double counting, and the
emission-factor-origin lens is reported next to (never instead of) the inventory provenance share."""
import pytest
from pydantic import ValidationError

from lca_core import reference
from lca_core.calculation import calculate
from lca_core.domain.models import ScenarioSettings
from lca_core.scenarios import resolve, scenario_from_template
from lca_core.validation.checks import run_validation

SMELTERS = ["01_vedanta_jharsuguda_ii", "02_mahan_singrauli", "03_balco_korba", "04_aditya_sambalpur", "05_vedanta_jharsuguda_i",
            "06_nalco_angul", "07_hindalco_hirakud", "08_hindalco_renukoot"]
REFINERIES = ["09_hindalco_belagavi", "10_utkal_rayagada", "11_vedanta_lanjigarh", "12_nalco_damanjodi", "13_hindalco_muri"]


def _val(source_id, key):
    return next(v.value for v in reference.sources()[source_id].values_used if v.key == key)


def _comp(fid, cid):
    return next(c for c in reference.factors()[fid].components if c.component_id == cid)


def _shares(result, table="by_provenance"):
    return {p["key"]: p["share"] for p in result["contributions"][table]}


def test_indian_aluminium_is_the_production_weighted_ccts_baseline():
    g = "SRC-CCTS-GEI-2025"
    out = [_val(g, f"smelter_{k}_output_t") for k in SMELTERS]
    gei = [_val(g, f"smelter_{k}_gei") for k in SMELTERS]
    smelt = sum(o * x for o, x in zip(out, gei)) / sum(out)
    assert _comp("EF-AL-IN", "smelting").value.const == pytest.approx(smelt, rel=1e-6)
    assert min(gei) <= smelt <= max(gei)
    rout = [_val(g, f"refinery_{k}_output_t") for k in REFINERIES]
    rgei = [_val(g, f"refinery_{k}_gei") for k in REFINERIES]
    ratio = _val("SRC-NALCO-ES-2024", "alumina_kg_per_t_al_fy2023_24") / 1000
    refine = sum(o * x for o, x in zip(rout, rgei)) / sum(rout) * ratio
    assert _comp("EF-AL-IN", "refining").value.const == pytest.approx(refine, rel=1e-6)
    # every Indian smelter is coal-powered: the Indian primary metal is more carbon-intensive than the global datasets used for imports
    assert smelt + refine > _comp("EF-AL-HOUSING", "primary").value.const > 0
    assert ratio > 1.889  # above the stoichiometric minimum for Al2O3 → Al


def test_indian_steel_stainless_and_cathode_factors_trace_to_the_register():
    assert _comp("EF-STEEL-IN", "primary").value.const == _val("SRC-MOS-STEEL-2024", "india_steel_tco2_per_tcs_2023_24")
    j = "SRC-JSL-ESG-FY25"
    i12 = _val(j, "jsl_s12_intensity_fy25")
    prod = (_val(j, "jsl_scope1_fy25") + _val(j, "jsl_scope2_location_fy25")) / i12
    assert _val(j, "jsl_scope3_total_fy25") / prod == pytest.approx(_val(j, "jsl_scope3_intensity_fy25"), abs=0.01)  # internal consistency
    ss = _comp("EF-STAINLESS-IN", "main")
    assert ss.value.const == pytest.approx(i12 + _val(j, "jsl_scope3_upstream_fy25") / prod, rel=1e-5)
    assert ss.uncertainty.low == i12 and ss.uncertainty.high == _val("SRC-OUTOKUMPU-2023-SS", "stainless_global_average_2023")
    cam = _comp("EF-LFP-CAM-IN", "main")
    a = {k: _val("SRC-IUPAC-2021-ATOMIC", k) for k in ("li", "fe", "p", "o")}
    m_lfp, m_fe2o3 = a["li"] + a["fe"] + a["p"] + 4 * a["o"], 2 * a["fe"] + 3 * a["o"]
    cam_kg = _val("SRC-VERMA-2026-MINERALS", "lfp_fe2o3_kg_per_kwh_pack") * 2 * m_lfp / m_fe2o3
    assert cam.value.const == pytest.approx(_val("SRC-VERMA-2026-MINERALS", "lfp_cam_gwp_per_kwh_pack") / cam_kg, rel=1e-5)
    for fid in ("EF-STEEL-IN", "EF-STAINLESS-IN", "EF-AL-IN", "EF-LFP-CAM-IN"):
        f = reference.factors()[fid]
        assert f.geography == "IN" and f.provenance_hint.value in ("INDIAN_PRIMARY", "INDIAN_ADAPTED")
    # recycled shares stay global proxies inside the Indian factors (no Indian secondary-route data yet)
    assert _comp("EF-AL-IN", "secondary").provenance_class.value == "GLOBAL_PROXY"
    assert _comp("EF-STEEL-IN", "secondary").provenance_class.value == "GLOBAL_PROXY"


def test_pack_steel_and_stainless_are_indian_adapted_in_every_scenario(ps_lfp, ps_nmc):
    for ps, ids in ((ps_lfp, ("X15", "X16")), (ps_nmc, ("N15", "N16"))):
        for eid in ids:
            e = next(x for x in ps.exchanges if x.exchange_id == eid)
            assert e.provenance_class.value == "INDIAN_ADAPTED" and e.factor_id.endswith("-IN") and not e.active_when
            assert e.adaptation.method and e.adaptation.references and e.adaptation.original_value_note
            assert e.pedigree.geographical == 2  # class-derived default for an Indian Adapted, India-located exchange


def test_localised_materials_need_domestic_cells():
    with pytest.raises(ValidationError, match="cells made in India"):
        ScenarioSettings(cell_origin="IMPORTED_CHINA", material_sourcing="INDIA_LOCALISED")
    assert ScenarioSettings(cell_origin="DOMESTIC_INDIA", material_sourcing="INDIA_LOCALISED").material_sourcing == "INDIA_LOCALISED"


def test_made_in_india_swaps_materials_without_double_counting(ps_lfp, domestic):
    mii = scenario_from_template("TPL-MADE-IN-INDIA")
    inv = resolve(ps_lfp, mii)
    status = {r.exchange.exchange_id: r.status for r in inv.exchanges}
    for imported, local in (("X06", "X27"), ("X09", "X28"), ("X12", "X29")):
        assert status[imported] == "INACTIVE" and status[local] == "INCLUDED"
        a = next(x for x in ps_lfp.exchanges if x.exchange_id == imported)
        b = next(x for x in ps_lfp.exchanges if x.exchange_id == local)
        assert a.quantity.canonical_value == b.quantity.canonical_value  # same cell design, Indian factor
    assert status["X23"] == status["X24"] == "INACTIVE" and status["X30"] == status["X31"] == status["X32"] == "INCLUDED"
    p = {k: v.value for k, v in inv.params.items()}
    assert p["localised_material_mass_kg_per_kwh"] + p["imported_material_mass_kg_per_kwh"] == pytest.approx(p["cell_mass_kg_per_kwh"], rel=1e-6)
    r = calculate(inv)
    assert r["reconciliation"]["ok"]
    v = run_validation(ps_lfp, mii, include_benchmark=False)
    assert next(c for c in v["checks"] if c["check_id"] == "MASS_BALANCE")["status"] == "PASS"
    # India-made cathode material and aluminium on today's coal-heavy supply raise the footprint above domestic cells alone
    assert r["total"]["value"] > calculate(resolve(ps_lfp, domestic))["total"]["value"]
    sh = _shares(r)
    assert sh["INDIAN_ADAPTED"] > 0.6 and sh["INDIAN_PRIMARY"] == 0.0


def test_localisation_warns_where_a_product_system_has_no_indian_materials(ps_nmc, domestic):
    inv = resolve(ps_nmc, scenario_from_template("TPL-MADE-IN-INDIA"))
    assert any(w["code"] == "NO_LOCALISED_ALTERNATIVES" for w in inv.warnings)
    assert calculate(inv)["total"]["value"] == pytest.approx(calculate(resolve(ps_nmc, domestic))["total"]["value"], rel=1e-12)


def test_factor_origin_lens_sits_beside_inventory_provenance(ps_lfp, baseline):
    for tpl in ("TPL-BASELINE", "TPL-DOMESTIC-CELLS", "TPL-MADE-IN-INDIA"):
        r = calculate(resolve(ps_lfp, scenario_from_template(tpl)))
        prov, origin = _shares(r), _shares(r, "by_factor_origin")
        assert sum(prov.values()) == pytest.approx(1.0) and sum(origin.values()) == pytest.approx(1.0)
        # a factor can only be as Indian as its own source: the lens never reports less Indian data than the inventory classes
        assert origin["INDIAN_PRIMARY"] + origin["INDIAN_ADAPTED"] >= prov["INDIAN_PRIMARY"] + prov["INDIAN_ADAPTED"] - 1e-12
        assert r["factor_origin_method"] and "never replaces" in r["factor_origin_method"]
    r = calculate(resolve(ps_lfp, baseline))
    ip = sum(c["value"] for x in r["contributions"]["by_exchange"] for c in x["components"] if c["factor_origin"] == "INDIAN_PRIMARY")
    assert _shares(r, "by_factor_origin")["INDIAN_PRIMARY"] == pytest.approx(ip / r["positive_total"], rel=1e-12)
    # the Indian-primary factors in the imported-cell baseline are exactly the India-located steps: pack steel, stainless and road freight
    ids = {x["exchange_id"] for x in r["contributions"]["by_exchange"] for c in x["components"] if c["factor_origin"] == "INDIAN_PRIMARY"}
    assert ids == {"X15", "X16", "X22", "X26"}
