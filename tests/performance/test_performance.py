"""Performance budgets (agents.md §8.1): large inventories, Monte Carlo and repeated API calls stay interactive."""
import time

import pytest

from lca_core import reference
from lca_core.calculation import calculate
from lca_core.scenarios import resolve, scenario_from_template
from lca_core.uncertainty import run_monte_carlo

pytestmark = pytest.mark.performance


def _large_system(copies: int):
    ps = reference.case_study("PS-LFP-E2W3W-PACK")
    data = ps.model_dump(mode="json")
    base = data["product_system"] if "product_system" in data else data
    ex = base["exchanges"]
    big = []
    for i in range(copies):
        for e in ex:
            big.append({**e, "exchange_id": f"{e['exchange_id']}_{i:03d}"})
    base["exchanges"] = big
    return type(ps).model_validate(data)


def test_large_inventory_calculates_quickly_and_reconciles():
    ps = _large_system(40)  # ~1,000 exchanges
    t0 = time.perf_counter()
    res = calculate(resolve(ps, scenario_from_template("TPL-BASELINE")))
    dt = time.perf_counter() - t0
    assert res["reconciliation"]["ok"]
    assert len(res["contributions"]["by_exchange"]) > 600
    assert dt < 5.0, f"deterministic calculation of a 1,000-exchange inventory took {dt:.2f}s"


def test_ten_thousand_monte_carlo_runs_within_budget():
    inv = resolve(reference.case_study("PS-LFP-E2W3W-PACK"), scenario_from_template("TPL-BASELINE"))
    t0 = time.perf_counter()
    mc = run_monte_carlo(inv, runs=10_000, seed=20261216)
    dt = time.perf_counter() - t0
    assert mc["settings"]["runs"] == 10_000
    assert dt < 5.0, f"10,000-run Monte Carlo took {dt:.2f}s"


def test_repeated_api_reads_stay_fast(api):
    api.get("/api/v1/studies/ST-LFP-CASE/inventory")
    t0 = time.perf_counter()
    for _ in range(25):
        r = api.get("/api/v1/studies/ST-LFP-CASE/inventory", params={"page_size": 500})
        assert r.status_code == 200
    per_call = (time.perf_counter() - t0) / 25
    assert per_call < 0.5, f"inventory endpoint averaged {per_call * 1000:.0f} ms"
