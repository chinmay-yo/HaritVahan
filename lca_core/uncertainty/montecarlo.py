"""Monte Carlo uncertainty propagation with fixed-seed reproducibility (abstract §4.5; P0.11).

* Default 10,000 runs, fixed recorded seed (numpy PCG64). Same inputs + seed + runs ⇒ identical output.
* Pedigree-derived lognormal spreads (median = deterministic value); explicitly justified uniform /
  triangular ranges where evidence bounds a value; NOT_QUANTIFIED inputs are held at their deterministic
  value and listed — a distribution is never invented.
* Reports median and P5–P95 and ranks variance drivers by Spearman rank correlation.
* The interval describes uncertainty WITHIN one scenario; between-scenario spread is reported elsewhere.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any

import numpy as np

from .. import ENGINE_VERSION, METHOD_ID, PEDIGREE_VERSION
from ..calculation.engine import input_hash
from ..domain.enums import DistributionKind
from ..domain.models import UncertaintySpec
from ..provenance.pedigree import BASIC_VARIANCE, pedigree_sigma
from ..scenarios.resolver import ResolvedInventory

DEFAULT_RUNS = 10_000
DEFAULT_SEED = 20261216
MAX_RUNS = 200_000


class MonteCarloError(ValueError):
    pass


@dataclass
class _Input:
    input_id: str
    input_type: str  # PARAM | QUANTITY | FACTOR_COMPONENT
    label: str
    base: float
    spec: UncertaintySpec
    pedigree: Any
    flow_category: str | None
    exchange_id: str | None = None
    factor_id: str | None = None
    component_id: str | None = None
    param_id: str | None = None
    source_ids: tuple[str, ...] = ()


def _sigma(spec: UncertaintySpec, pedigree, flow_category: str | None) -> float:
    if spec.kind == DistributionKind.LOGNORMAL:
        return float(spec.sigma_ln)
    basic = spec.basic_variance if spec.basic_variance is not None else BASIC_VARIANCE.get(flow_category or "FACTOR", 0.0006)
    if pedigree is None:
        return math.sqrt(basic)
    return pedigree_sigma(pedigree, basic)


def _sample(rng: np.random.Generator, inp: _Input, n: int) -> np.ndarray:
    s = inp.spec
    k = s.kind
    if k == DistributionKind.LOGNORMAL_PEDIGREE or k == DistributionKind.LOGNORMAL:
        sigma = _sigma(s, inp.pedigree, inp.flow_category)
        if inp.base <= 0:
            return np.full(n, inp.base)
        return inp.base * np.exp(sigma * rng.standard_normal(n))
    if k == DistributionKind.NORMAL:
        return inp.base + float(s.sd) * rng.standard_normal(n)
    if k == DistributionKind.UNIFORM:
        return rng.uniform(float(s.low), float(s.high), n)
    if k == DistributionKind.TRIANGULAR:
        lo, mo, hi = float(s.low), float(s.mode), float(s.high)
        return rng.triangular(lo, mo, hi, n)
    return np.full(n, inp.base)


def _is_stochastic(spec: UncertaintySpec) -> bool:
    return spec.kind not in (DistributionKind.FIXED, DistributionKind.NOT_QUANTIFIED)


def _rank(a: np.ndarray) -> np.ndarray:
    order = np.argsort(a, kind="mergesort")
    r = np.empty_like(order, dtype=float)
    r[order] = np.arange(a.size, dtype=float)
    return r


def _spearman(x: np.ndarray, y_rank_std: np.ndarray) -> float:
    rx = _rank(x)
    rx = (rx - rx.mean())
    sd = rx.std()
    if sd == 0:
        return 0.0
    return float(np.mean(rx / sd * y_rank_std))


def run_monte_carlo(inv: ResolvedInventory, runs: int = DEFAULT_RUNS, seed: int = DEFAULT_SEED, progress=None, histogram_bins: int = 40) -> dict[str, Any]:
    if not (100 <= runs <= MAX_RUNS):
        raise MonteCarloError(f"runs must be between 100 and {MAX_RUNS}")
    if seed < 0:
        raise MonteCarloError("seed must be a non-negative integer")
    rng = np.random.Generator(np.random.PCG64(seed))
    n = runs

    included = inv.included()
    used_params: set[str] = set()
    for re_ in included:
        q = re_.exchange.quantity
        if q.mode == "PARAM":
            used_params.add(q.param)
        if q.mode == "TRANSPORT":
            used_params.update([q.mass_param, q.distance_param])
        for c in re_.factor.components:
            used_params.update([*c.mul, *c.div, *c.one_minus_div])
            if c.weight_param:
                used_params.add(c.weight_param)

    inputs: list[_Input] = []
    not_quantified: list[dict] = []
    for pid in sorted(used_params):
        p = inv.params[pid]
        inputs.append(_Input(f"param:{pid}", "PARAM", p.label, p.value, p.uncertainty, p.pedigree, None, param_id=pid,
                             source_ids=tuple(p.source_ids)))
    for re_ in sorted(included, key=lambda r: r.exchange_id):
        e = re_.exchange
        if e.quantity.mode == "LITERAL":
            spec = e.quantity.uncertainty
            inputs.append(_Input(f"qty:{e.exchange_id}", "QUANTITY", f"{e.flow_name} — quantity", float(re_.quantity_value), spec,
                                 e.pedigree, e.flow_category.value, exchange_id=e.exchange_id, source_ids=tuple(e.source_ids)))
            if spec.kind == DistributionKind.NOT_QUANTIFIED:
                not_quantified.append({"input_id": f"qty:{e.exchange_id}", "label": e.flow_name, "reason": spec.reason_not_quantified})
        for c in re_.factor.components:
            iid = f"ef:{e.exchange_id}:{re_.factor.factor_id}:{c.component_id}"
            inputs.append(_Input(iid, "FACTOR_COMPONENT", f"{re_.factor.name} — {c.label}", c.const, c.uncertainty, c.factor_pedigree,
                                 "FACTOR", exchange_id=e.exchange_id, factor_id=re_.factor.factor_id, component_id=c.component_id,
                                 source_ids=tuple(c.source_ids)))
            if c.uncertainty.kind == DistributionKind.NOT_QUANTIFIED:
                not_quantified.append({"input_id": iid, "label": c.label, "reason": c.uncertainty.reason_not_quantified})

    # Factor components shared by several exchanges are sampled once per factor (correlated), keyed by factor/component.
    samples: dict[str, np.ndarray] = {}
    shared_ef: dict[str, np.ndarray] = {}
    for idx, inp in enumerate(inputs):
        if inp.input_type == "FACTOR_COMPONENT":
            key = f"{inp.factor_id}:{inp.component_id}"
            if key not in shared_ef:
                shared_ef[key] = _sample(rng, inp, n) if _is_stochastic(inp.spec) else np.full(n, inp.base)
            samples[inp.input_id] = shared_ef[key]
        else:
            samples[inp.input_id] = _sample(rng, inp, n) if _is_stochastic(inp.spec) else np.full(n, inp.base)
        if progress and idx % 8 == 0:
            progress(min(0.6, 0.6 * (idx + 1) / max(1, len(inputs))))

    P = {inp.param_id: samples[inp.input_id] for inp in inputs if inp.input_type == "PARAM"}
    total = np.zeros(n)
    cell = np.zeros(n)
    for re_ in included:
        e = re_.exchange
        q = e.quantity
        if q.mode == "LITERAL":
            A = samples[f"qty:{e.exchange_id}"]
        elif q.mode == "PARAM":
            A = P[q.param] * q.multiplier
        else:
            A = P[q.mass_param] / 1000.0 * P[q.distance_param]
        ef = np.zeros(n)
        for c in re_.factor.components:
            v = samples[f"ef:{e.exchange_id}:{re_.factor.factor_id}:{c.component_id}"].copy()
            for pid in c.mul:
                v = v * P[pid]
            for pid in c.div:
                v = v / P[pid]
            for pid in c.one_minus_div:
                v = v / (1.0 - P[pid])
            if c.weight_param:
                w = P[c.weight_param]
                v = v * ((1.0 - w) if c.weight_complement else w)
            ef = ef + v * c.gwp
        contrib = A * ef
        total += contrib
        if e.scope_level.value == "CELL":
            cell += contrib
    if progress:
        progress(0.8)

    q = np.percentile(total, [2.5, 5, 25, 50, 75, 95, 97.5])
    stats = {"mean": float(total.mean()), "median": float(q[3]), "p2_5": float(q[0]), "p5": float(q[1]), "p25": float(q[2]),
             "p75": float(q[4]), "p95": float(q[5]), "p97_5": float(q[6]), "std": float(total.std(ddof=1)),
             "min": float(total.min()), "max": float(total.max())}
    stats["cv"] = stats["std"] / stats["mean"] if stats["mean"] else None
    counts, edges = np.histogram(total, bins=histogram_bins)

    yr = _rank(total)
    yr = (yr - yr.mean()) / (yr.std() or 1.0)
    sens = []
    seen_shared: set[str] = set()
    for inp in inputs:
        if not _is_stochastic(inp.spec):
            continue
        key = f"{inp.factor_id}:{inp.component_id}" if inp.input_type == "FACTOR_COMPONENT" else inp.input_id
        if key in seen_shared:
            continue
        seen_shared.add(key)
        rho = _spearman(samples[inp.input_id], yr)
        sens.append({"input_id": inp.input_id, "input_type": inp.input_type, "label": inp.label, "exchange_id": inp.exchange_id,
                     "factor_id": inp.factor_id, "component_id": inp.component_id, "param_id": inp.param_id,
                     "distribution": inp.spec.kind.value, "base_value": inp.base, "source_ids": list(inp.source_ids), "spearman_rho": rho})
    denom = sum(s["spearman_rho"] ** 2 for s in sens) or 1.0
    for s in sens:
        s["rho_squared_share"] = s["spearman_rho"] ** 2 / denom
        s["direction"] = "increases" if s["spearman_rho"] > 0 else "decreases"
    sens.sort(key=lambda s: -abs(s["spearman_rho"]))

    cq = np.percentile(cell, [5, 50, 95]) if cell.any() else None
    if progress:
        progress(1.0)
    det_total = None
    try:
        from ..calculation.engine import calculate
        det_total = calculate(inv)["total"]["value"]
    except Exception:  # pragma: no cover - deterministic engine errors surface elsewhere
        pass
    return {
        "kind": "MONTE_CARLO",
        "label": "Uncertainty within one scenario (input-data uncertainty) — not the spread between scenarios",
        "settings": {"runs": runs, "seed": seed, "sampler": "numpy.random.Generator(PCG64)", "numpy_version": np.__version__},
        "engine_version": ENGINE_VERSION,
        "method_id": METHOD_ID,
        "pedigree_version": PEDIGREE_VERSION,
        "input_hash": input_hash(inv),
        "deterministic_total": det_total,
        "statistics": stats,
        "cell_level": ({"p5": float(cq[0]), "median": float(cq[1]), "p95": float(cq[2])} if cq is not None else None),
        "histogram": {"bin_edges": [float(x) for x in edges], "counts": [int(c) for c in counts]},
        "sensitivity": sens,
        "sensitivity_method": "Spearman rank correlation between each sampled input and the total; share = ρ² / Σρ² (approximate contribution to variance).",
        "n_inputs": len(inputs),
        "n_stochastic_inputs": sum(1 for i in inputs if _is_stochastic(i.spec)),
        "not_quantified": not_quantified,
        "shared_factor_sampling": "Each factor component is sampled once per run and shared by every exchange that uses it (correlated).",
        "scenario": {"id": inv.scenario.scenario_id, "name": inv.scenario.name},
        "unit": "kgCO2e",
        "per": inv.product_system.functional_unit.description,
    }
