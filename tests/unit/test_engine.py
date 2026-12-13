"""Deterministic engine: tests 2, 3, 4, 8, 9, 12, 13 and P0.9 acceptance criteria."""
import copy

import pytest

from lca_core.calculation import CalculationError, calculate
from lca_core.domain.models import ProductSystem
from lca_core.scenarios import diff_resolved, resolve, scenario_from_template
from lca_core.scenarios.resolver import clone_scenario
from lca_core.validation import comparability


def test_contributions_sum_to_headline(ps_lfp, ps_nmc, ps_pt, baseline):
    for ps in (ps_lfp, ps_nmc, ps_pt):
        r = calculate(resolve(ps, baseline))
        assert r["reconciliation"]["ok"]
        assert sum(x["value"] for x in r["contributions"]["by_exchange"]) == pytest.approx(r["total"]["value"], abs=1e-9)
        assert sum(x["value"] for x in r["contributions"]["by_stage"]) == pytest.approx(r["total"]["value"], abs=1e-9)


def test_same_inputs_same_result_and_hash(ps_lfp, baseline):
    a, b = calculate(resolve(ps_lfp, baseline)), calculate(resolve(ps_lfp, baseline))
    assert a["total"]["value"] == b["total"]["value"]
    assert a["input_hash"] == b["input_hash"]
    assert a["engine"]["version"] and a["method"]["id"] == "IPCC-AR6-GWP100"


def test_core_excludes_use_maintenance_and_eol(ps_lfp, baseline):
    r = calculate(resolve(ps_lfp, baseline))
    assert set(r["boundary"]["excluded_stages"]) == {"USE_PHASE", "MAINTENANCE", "END_OF_LIFE"}
    assert {x["stage"] for x in r["contributions"]["by_exchange"]} <= set(r["boundary"]["included_stages"])


def test_non_core_stage_cannot_enter_core_total(ps_lfp, baseline):
    d = copy.deepcopy(ps_lfp.model_dump(mode="json"))
    d["exchanges"][0]["stage"] = "USE_PHASE"
    with pytest.raises(CalculationError):
        calculate(resolve(ProductSystem.model_validate(d), baseline))


def test_eol_credits_never_alter_core_total(ps_lfp, baseline):
    core = calculate(resolve(ps_lfp, baseline))
    with_eol = calculate(resolve(ps_lfp, clone_scenario(baseline, settings={"eol_enabled": True})))
    assert with_eol["total"]["value"] == core["total"]["value"]
    assert with_eol["eol_extension"]["credits_total"] < 0
    assert with_eol["eol_extension"]["core_total_unchanged"] == core["total"]["value"]


def test_missing_factor_is_unresolved_not_zero(ps_lfp, baseline):
    d = copy.deepcopy(ps_lfp.model_dump(mode="json"))
    x06 = next(e for e in d["exchanges"] if e["exchange_id"] == "X06")
    x06["factor_id"] = "EF-DOES-NOT-EXIST"
    r = calculate(resolve(ProductSystem.model_validate(d), baseline))
    assert "X06" in {u["exchange_id"] for u in r["unresolved"]}
    assert "X06" not in {x["exchange_id"] for x in r["contributions"]["by_exchange"]}
    assert any(w["code"] == "UNRESOLVED_EXCLUDED" and w.get("exchange_id") == "X06" for w in r["warnings"])


def test_pack_assembly_gap_is_reported_not_zeroed(ps_lfp, baseline):
    r = calculate(resolve(ps_lfp, baseline))
    assert "X20" in {u["exchange_id"] for u in r["unresolved"]}


def _elec(r):
    return sum(x["value"] for x in r["contributions"]["by_exchange"] if x["flow_category"] == "ELECTRICITY")


@pytest.mark.parametrize("tpl,param", [("TPL-DOMESTIC-CELLS", "grid_ef_gen_IN"), ("TPL-BASELINE", "grid_ef_CN")])
def test_grid_factor_direction(ps_lfp, tpl, param):
    sc = scenario_from_template(tpl)
    base = calculate(resolve(ps_lfp, sc))
    v = next(p["value"] for p in base["parameters_used"] if p["param_id"] == param)
    up = calculate(resolve(ps_lfp, sc, extra_param_overrides={param: v * 1.2}))
    down = calculate(resolve(ps_lfp, sc, extra_param_overrides={param: v * 0.8}))
    assert _elec(up) > _elec(base) > _elec(down)  # higher factor never lowers; lower never raises


def test_cea_edition_changes_follow_factor_order(ps_lfp):
    tots = {}
    for tpl in ("TPL-DOMESTIC-CELLS", "TPL-CEA-V21", "TPL-CEA-V20"):
        tots[tpl] = calculate(resolve(ps_lfp, scenario_from_template(tpl)))["total"]["value"]
    assert tots["TPL-DOMESTIC-CELLS"] < tots["TPL-CEA-V21"] < tots["TPL-CEA-V20"]  # 0.675 < 0.710 < 0.727


def test_provenance_shares_reconcile_and_are_not_row_counts(ps_lfp, domestic):
    r = calculate(resolve(ps_lfp, domestic))
    shares = {p["key"]: p["share"] for p in r["contributions"]["by_provenance"]}
    assert sum(shares.values()) == pytest.approx(1.0)
    assert sum(p["value"] for p in r["contributions"]["by_provenance"]) == pytest.approx(r["positive_total"])
    n = len(r["contributions"]["by_exchange"])
    adapted_rows = sum(1 for x in r["contributions"]["by_exchange"] if x["provenance_class"] == "INDIAN_ADAPTED")
    assert shares["INDIAN_ADAPTED"] != pytest.approx(adapted_rows / n)
    # the coal fuel-chain uplift inside the Indian electricity exchange is attributed to Global Proxy
    x14 = next(x for x in r["contributions"]["by_exchange"] if x["exchange_id"] == "X14")
    up = next(c for c in x14["components"] if c["component_id"] == "upstream_fuel_chain")
    assert up["provenance_class"] == "GLOBAL_PROXY"


def test_electricity_corrections_increase_factor_and_are_traceable(ps_lfp):
    corrected = calculate(resolve(ps_lfp, scenario_from_template("TPL-DOMESTIC-CELLS")))
    naive = calculate(resolve(ps_lfp, scenario_from_template("TPL-GENERATION-ONLY")))
    assert _elec(corrected) > _elec(naive)
    x14 = next(x for x in corrected["contributions"]["by_exchange"] if x["exchange_id"] == "X14")
    gases = {c["gas"] for c in x14["components"]}
    assert {"CO2", "CH4_FOSSIL", "N2O", "CO2E"} == gases
    co2 = next(c for c in x14["components"] if c["component_id"] == "co2_delivered")
    assert co2["ef_kgco2e_per_unit"] == pytest.approx(0.675 / (1 - 0.177))


def test_scenario_delta_lists_only_changed_variables(ps_lfp, baseline, domestic):
    d = diff_resolved(resolve(ps_lfp, baseline), resolve(ps_lfp, domestic))
    keys = {(c["kind"], c["key"]) for c in d["changes"]}
    assert ("SETTING", "cell_origin") in keys
    assert ("SETTING", "cea_edition") not in keys
    assert any(k == "EXCHANGE_STATUS" for k, _ in keys)


def test_pack_and_powertrain_cannot_be_compared(ps_lfp, ps_pt, baseline):
    a = calculate(resolve(ps_lfp, baseline))
    b = calculate(resolve(ps_pt, baseline))
    c = comparability(a, b)
    assert not c["comparable"]
    assert any("functional units" in m.lower() or "product-system types" in m.lower() for m in c["blocking"])


def test_chemistry_comparison_allowed_with_warnings(ps_lfp, ps_nmc, baseline):
    c = comparability(calculate(resolve(ps_lfp, baseline)), calculate(resolve(ps_nmc, baseline)))
    assert c["comparable"] and any("Chemistry differs" in w for w in c["warnings"])


def test_powertrain_reports_per_kg_and_synthetic_flag(ps_pt, baseline):
    r = calculate(resolve(ps_pt, baseline))
    assert r["per_kg"]["value"] == pytest.approx(r["total"]["value"] / 11.5)
    assert r["synthetic_share"] == pytest.approx(1.0)
    assert any(w["code"] == "SYNTHETIC_DATA" for w in r["warnings"])


def test_rail_without_sourced_factor_is_blocked_not_zero(ps_lfp):
    r = calculate(resolve(ps_lfp, scenario_from_template("TPL-RAIL-DOMESTIC")))
    unresolved = {u["exchange_id"] for u in r["unresolved"]}
    assert {"X22", "X26"} <= unresolved


def test_blocked_conservative_edition_cannot_be_selected(ps_lfp):
    from lca_core.scenarios import ScenarioError
    sc = clone_scenario(scenario_from_template("TPL-DOMESTIC-CELLS"), settings={"cea_edition": "CEA_CONSERVATIVE_EXCL_RE"})
    with pytest.raises(ScenarioError):
        resolve(ps_lfp, sc)
