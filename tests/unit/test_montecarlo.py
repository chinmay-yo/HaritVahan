"""Mandatory scientific test 7: same seed + same inputs ⇒ same Monte Carlo output; reporting fields present."""
import pytest

from lca_core.scenarios import resolve
from lca_core.uncertainty import DEFAULT_RUNS, MonteCarloError, run_monte_carlo


def test_fixed_seed_reproduces_exactly(ps_lfp, baseline):
    inv = resolve(ps_lfp, baseline)
    a = run_monte_carlo(inv, runs=5000, seed=7)
    b = run_monte_carlo(inv, runs=5000, seed=7)
    assert a["statistics"] == b["statistics"]
    assert a["histogram"] == b["histogram"]
    assert [s["spearman_rho"] for s in a["sensitivity"]] == [s["spearman_rho"] for s in b["sensitivity"]]


def test_different_seed_differs(ps_lfp, baseline):
    inv = resolve(ps_lfp, baseline)
    assert run_monte_carlo(inv, runs=2000, seed=1)["statistics"]["median"] != run_monte_carlo(inv, runs=2000, seed=2)["statistics"]["median"]


def test_reports_required_fields_and_defaults(ps_lfp, baseline):
    r = run_monte_carlo(resolve(ps_lfp, baseline))
    assert DEFAULT_RUNS == 10_000
    assert r["settings"]["runs"] == 10_000 and isinstance(r["settings"]["seed"], int)
    s = r["statistics"]
    assert s["p5"] < s["median"] < s["p95"]
    assert "within one scenario" in r["label"].lower()
    assert r["input_hash"]


def test_top_driver_is_cell_energy_for_lfp(ps_lfp, baseline):
    r = run_monte_carlo(resolve(ps_lfp, baseline), runs=4000, seed=3)
    assert r["sensitivity"][0]["param_id"] == "cell_energy_intensity"
    assert sum(x["rho_squared_share"] for x in r["sensitivity"]) == pytest.approx(1.0)
    assert all(x["source_ids"] is not None for x in r["sensitivity"])


def test_not_quantified_inputs_are_held_fixed_and_listed(ps_pt, baseline):
    r = run_monte_carlo(resolve(ps_pt, baseline), runs=1000, seed=1)
    assert r["not_quantified"], "synthetic powertrain quantities are NOT_QUANTIFIED"
    ids = {n["input_id"] for n in r["not_quantified"]}
    assert all(s["input_id"] not in ids for s in r["sensitivity"])


def test_invalid_settings_rejected(ps_lfp, baseline):
    with pytest.raises(MonteCarloError):
        run_monte_carlo(resolve(ps_lfp, baseline), runs=10)
    with pytest.raises(MonteCarloError):
        run_monte_carlo(resolve(ps_lfp, baseline), seed=-1)
