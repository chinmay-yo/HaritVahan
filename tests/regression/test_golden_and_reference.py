"""Regression fixtures: known study results and the reference-data build must not change unexpectedly."""
import importlib.util
import json
from pathlib import Path

import pytest

from lca_core import reference
from lca_core.calculation import calculate
from lca_core.scenarios import resolve, scenario_from_template
from lca_core.uncertainty import run_monte_carlo

ROOT = Path(__file__).resolve().parents[2]
GOLDEN = json.loads((ROOT / "tests" / "fixtures" / "golden_results.json").read_text())


@pytest.mark.parametrize("psid", list(GOLDEN["results"]))
def test_deterministic_results_match_golden(psid):
    ps = reference.case_study(psid)
    for tpl, exp in GOLDEN["results"][psid].items():
        if tpl.startswith("MC-"):
            continue
        r = calculate(resolve(ps, scenario_from_template(tpl)))
        assert r["total"]["value"] == pytest.approx(exp["total"], abs=1e-9), (psid, tpl)
        if exp["cell_level_subtotal"] is not None:
            assert r["cell_level_subtotal"] == pytest.approx(exp["cell_level_subtotal"], abs=1e-9)
        for k, v in exp["provenance"].items():
            assert {p["key"]: p["share"] for p in r["contributions"]["by_provenance"]}[k] == pytest.approx(v, abs=1e-12)
        for k, v in exp["factor_origin"].items():
            assert {p["key"]: p["share"] for p in r["contributions"]["by_factor_origin"]}[k] == pytest.approx(v, abs=1e-12)
        assert sorted(u["exchange_id"] for u in r["unresolved"]) == exp["unresolved"]
        if "eol_net" in exp:
            assert r["eol_extension"]["net"] == pytest.approx(exp["eol_net"], abs=1e-9)


@pytest.mark.parametrize("psid", ["PS-LFP-E2W3W-PACK"])
def test_monte_carlo_matches_golden(psid):
    exp = GOLDEN["results"][psid]["MC-BASELINE-10000-20261216"]
    mc = run_monte_carlo(resolve(reference.case_study(psid), scenario_from_template("TPL-BASELINE")), runs=10_000, seed=20261216)
    for k in ("median", "p5", "p95"):
        assert mc["statistics"][k] == pytest.approx(exp[k], rel=1e-9)


def test_reference_data_build_has_no_drift():
    spec = importlib.util.spec_from_file_location("build_reference_data", ROOT / "scripts" / "build_reference_data.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    ref = ROOT / "data" / "reference"
    assert json.loads((ref / "factors.json").read_text())["factors"] == json.loads(json.dumps(mod.build_factors()))
    assert json.loads((ref / "case_studies" / "lfp_e2w3w_pack.json").read_text()) == json.loads(json.dumps(mod.build_lfp()))
    assert json.loads((ref / "case_studies" / "nmc811_e2w3w_pack.json").read_text()) == json.loads(json.dumps(mod.build_nmc811()))
    assert json.loads((ref / "electricity.json").read_text()) == json.loads(json.dumps(mod.build_electricity()))
    assert json.loads((ref / "benchmarks.json").read_text())["benchmarks"] == json.loads(json.dumps(mod.build_benchmarks()))


def test_every_number_comes_from_the_source_register():
    reg = reference.sources()
    for f in reference.factors().values():
        for sid in f.source_ids:
            assert sid in reg, (f.factor_id, sid)
        for c in f.components:
            for sid in c.source_ids:
                assert sid in reg, (f.factor_id, c.component_id, sid)
    for psid in reference.CASE_STUDY_FILES:
        for e in reference.case_study(psid).exchanges:
            for sid in e.source_ids:
                assert sid in reg, (psid, e.exchange_id, sid)
