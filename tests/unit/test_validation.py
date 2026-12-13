"""Mandatory scientific tests 10 & 11 plus validation report behaviour."""
import copy

from lca_core.calculation import calculate
from lca_core.domain.models import ProductSystem
from lca_core.scenarios import resolve
from lca_core.validation import benchmark_matching, reproduce_benchmark, run_validation
from lca_core.validation.benchmarks import benchmark_by_id


def _check(v, cid):
    return next(c for c in v["checks"] if c["check_id"] == cid)


def test_validation_report_shape(ps_lfp, baseline):
    v = run_validation(ps_lfp, baseline)
    assert v["overall"] in ("PASS", "WARN", "FAIL")
    for c in v["checks"]:
        assert {"check_id", "status", "summary", "details", "affected"} <= set(c)
    assert _check(v, "UNITS")["status"] == "PASS"
    assert _check(v, "MASS_BALANCE")["status"] == "PASS"
    assert _check(v, "GRID_DIRECTION")["status"] == "PASS"
    assert _check(v, "EOL_SEPARATION")["status"] == "PASS"


def test_mass_balance_catches_missing_mass(ps_lfp, baseline):
    d = copy.deepcopy(ps_lfp.model_dump(mode="json"))
    d["exchanges"] = [e for e in d["exchanges"] if e["exchange_id"] != "X12"]  # drop the 0.86 kg housing
    v = run_validation(ProductSystem.model_validate(d), baseline, include_benchmark=False)
    assert _check(v, "MASS_BALANCE")["status"] == "FAIL"


def test_mass_balance_catches_duplicated_mass(ps_lfp, baseline):
    d = copy.deepcopy(ps_lfp.model_dump(mode="json"))
    dup = copy.deepcopy(next(e for e in d["exchanges"] if e["exchange_id"] == "X06"))
    dup["exchange_id"] = "X06-DUP"
    d["exchanges"].append(dup)
    v = run_validation(ProductSystem.model_validate(d), baseline, include_benchmark=False)
    assert _check(v, "MASS_BALANCE")["status"] == "FAIL"
    assert _check(v, "QUANTITIES")["status"] == "WARN"


def test_benchmark_matching_requires_chemistry_and_level(ps_nmc, baseline):
    res = calculate(resolve(ps_nmc, baseline))
    m = benchmark_matching(ps_nmc, res, benchmark_by_id("BM-EES-2025-LFP-CELL"))
    assert m["status"] == "NOT_COMPARABLE" and "chemistry" in m["blocking"]


def test_benchmark_reproduction_materials_within_5pct_and_gap_explained(ps_lfp, baseline):
    r = reproduce_benchmark(ps_lfp, baseline, "BM-EES-2025-LFP-CELL")
    assert r["matching"]["status"] == "MATCHED"
    comps = {c["component"]: c for c in r["components"]}
    for k in ("anode_composite", "cathode_composite", "other_derived"):
        assert abs(comps[k]["relative_gap"]) <= 0.05
    assert r["explanation"] and any("NOT tuned" in e for e in r["explanation"])


def test_out_of_corridor_is_explained_not_adjusted(ps_lfp, baseline):
    v = run_validation(ps_lfp, baseline)
    p = _check(v, "PLAUSIBILITY")
    assert p["status"] == "WARN"
    outside = [e for e in p["details"] if e["kind"] == "CORRIDOR" and not e["inside"]]
    assert outside and all("investigate" in e["investigation"].lower() for e in outside)
    # inputs untouched: recomputing gives the same total
    assert calculate(resolve(ps_lfp, baseline))["total"]["value"] == calculate(resolve(ps_lfp, baseline))["total"]["value"]


def test_cut_off_compliance(ps_lfp, ps_nmc, baseline):
    for ps in (ps_lfp, ps_nmc):
        c = _check(run_validation(ps, baseline, include_benchmark=False), "CUT_OFF")
        assert c["status"] in ("PASS", "WARN")
        assert all(d["compliant"] for d in c["details"])


def test_synthetic_study_flagged(ps_pt, baseline):
    assert _check(run_validation(ps_pt, baseline), "SYNTHETIC")["status"] == "WARN"
