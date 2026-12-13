"""Benchmark matching and reproduction (abstract §4.6; P0.12; features §9.5).

Benchmarks are compared only after matching chemistry, functional unit, boundary, geography and
method; mismatches are reported, never hidden. Out-of-corridor results trigger investigation — the
system never alters inputs to force a match.
"""
from __future__ import annotations

from typing import Any

from .. import reference
from ..calculation.engine import calculate
from ..domain.models import ProductSystem, Scenario
from ..scenarios.resolver import clone_scenario, resolve


def list_benchmarks() -> list[dict]:
    return reference.benchmarks()


def benchmark_by_id(bid: str) -> dict:
    for b in reference.benchmarks():
        if b["benchmark_id"] == bid:
            return b
    raise KeyError(bid)


def benchmark_matching(ps: ProductSystem, result: dict, bm: dict, level_value: float | None = None) -> dict:
    """Return a matching report for comparing `result` with benchmark `bm`."""
    checks = []
    chem_ok = bm["chemistry"] == (ps.chemistry or "") and bm["chemistry"] != "UNSPECIFIED"
    checks.append({"dimension": "chemistry", "ours": ps.chemistry, "benchmark": bm["chemistry"], "match": chem_ok})
    level = bm["level"]
    ours_level = {"CELL": "cell-level subtotal (cell materials + cell manufacturing)", "PACK": "pack total (core boundary)",
                  "CELL_MATERIALS": "cell materials subtotal"}.get(level, level)
    checks.append({"dimension": "level / boundary", "ours": ours_level, "benchmark": f"{level} — {bm['boundary']}", "match": ps.type.value == "BATTERY_PACK"})
    checks.append({"dimension": "functional unit", "ours": "per kWh (1 kWh_cell per kWh_pack)", "benchmark": bm["functional_unit"], "match": True})
    geo_ours = ",".join(f"{k}:{v.get('resolved_location')}" for k, v in result.get("electricity", {}).items()) or "n/a"
    geo_match = bm["kind"] == "REPRODUCTION" and result["scenario"]["settings"].get("electricity_location_override") == "DE_BENCHMARK"
    checks.append({"dimension": "geography (electricity)", "ours": geo_ours, "benchmark": bm["geography"], "match": geo_match,
                   "note": None if geo_match else "Production geography differs — corridor used as a plausibility smoke check only."})
    checks.append({"dimension": "impact method", "ours": "IPCC AR6 GWP100 (literature CO2e factors as reported)", "benchmark": bm["method"],
                   "match": False, "note": "Characterisation bases differ in detail (flagged)."})
    blocking = [c["dimension"] for c in checks if c["dimension"] in ("chemistry", "level / boundary") and not c["match"]]
    status = "NOT_COMPARABLE" if blocking else ("MATCHED" if all(c["match"] for c in checks if c["dimension"] != "impact method") else "PARTIAL")
    return {"benchmark_id": bm["benchmark_id"], "status": status, "checks": checks, "blocking": blocking}


def _level_value(result: dict, level: str) -> float | None:
    if level == "CELL":
        return result.get("cell_level_subtotal")
    if level == "CELL_MATERIALS":
        return result.get("cell_materials_subtotal")
    if level == "PACK":
        return result["total"]["value"]
    return None


def corridor_assessment(ps: ProductSystem, result: dict) -> list[dict]:
    out = []
    for bm in reference.benchmarks():
        if bm["kind"] not in ("CORRIDOR", "POINT", "CONTEXT"):
            continue
        if bm["chemistry"] not in (ps.chemistry, "UNSPECIFIED"):
            continue
        val = _level_value(result, bm["level"])
        if val is None:
            continue
        m = benchmark_matching(ps, result, bm)
        entry = {"benchmark_id": bm["benchmark_id"], "label": bm["label"], "kind": bm["kind"], "level": bm["level"], "ours": val,
                 "unit": bm["unit"], "confidence": bm["confidence"], "source_ids": bm["source_ids"], "matching": m}
        if bm["kind"] == "CORRIDOR":
            lo, hi = bm["low"], bm["high"]
            inside = lo <= val <= hi
            entry.update({"low": lo, "high": hi, "median": bm.get("median"), "inside": inside,
                          "deviation": 0.0 if inside else (val - hi if val > hi else val - lo)})
        elif bm["kind"] == "POINT":
            entry.update({"value": bm["value"], "ratio": val / bm["value"] if bm["value"] else None})
        else:
            entry.update({"points": bm.get("points")})
        out.append(entry)
    return out


def reproduce_benchmark(ps: ProductSystem, base_scenario: Scenario, benchmark_id: str) -> dict[str, Any]:
    bm = benchmark_by_id(benchmark_id)
    if bm["kind"] != "REPRODUCTION":
        raise ValueError(f"{benchmark_id} is not a reproduction benchmark")
    if bm.get("applies_to_product_system") and bm["applies_to_product_system"] != ps.product_system_id:
        return {"benchmark_id": benchmark_id, "status": "NOT_APPLICABLE",
                "message": f"Benchmark defined for {bm['applies_to_product_system']}; this study is {ps.product_system_id}."}
    cfg = bm["reproduction_config"]
    sc = clone_scenario(base_scenario, scenario_id=f"{base_scenario.scenario_id}__{benchmark_id}", name=f"Benchmark reproduction — {bm['label']}",
                        kind="SENSITIVITY", settings=cfg.get("settings", {}), parameter_overrides=cfg.get("parameter_overrides", {}))
    res = calculate(resolve(ps, sc))
    by_mat: dict[str, float] = {}
    for row in res["contributions"]["by_exchange"]:
        by_mat[row["material_key"] or row["flow_name"]] = by_mat.get(row["material_key"] or row["flow_name"], 0.0) + row["value"]
    comps = []
    for name, bval in bm["components"].items():
        keys = bm["component_map"][name]
        ours = sum(by_mat.get(k, 0.0) for k in keys)
        gap = ours - bval
        rel = gap / bval if bval else None
        comps.append({"component": name, "benchmark": bval, "ours": ours, "gap": gap, "relative_gap": rel, "material_keys": keys,
                      "note": bm.get("component_notes", {}).get(name)})
    total_ours = res["total"]["value"]
    total_gap = total_ours - bm["value"]
    # Explanation: identify the dominant gap component and describe its driver.
    dominant = max(comps, key=lambda c: abs(c["gap"]))
    explanation = []
    for c in comps:
        if c["relative_gap"] is not None and abs(c["relative_gap"]) <= 0.05:
            explanation.append(f"{c['component'].replace('_', ' ')}: reproduced within {abs(c['relative_gap']):.1%}.")
    if dominant["component"] == "cell_production":
        energy = res["parameters_used"]
        ce = next((p for p in energy if p["param_id"] == "cell_energy_intensity"), None)
        de = next((p for p in energy if p["param_id"] == "grid_ef_DE_benchmark"), None)
        if ce and de:
            implied = bm["components"]["cell_production"] / de["value"]
            explanation.append(
                f"Cell production drives the gap ({dominant['gap']:+.1f} kgCO2e/kWh): this model uses {ce['value']:.1f} kWh/kWh_cell "
                f"(Degen et al. 2023, all treated as electricity) whereas the benchmark's {bm['components']['cell_production']} kgCO2e/kWh at "
                f"{de['value']} kgCO2e/kWh implies ≈{implied:.1f} kWh/kWh_cell if all-electric (it also uses natural gas). "
                "The input is NOT tuned to close the gap (features §9.5).")
    else:
        explanation.append(f"Largest gap: {dominant['component']} ({dominant['gap']:+.2f} kgCO2e/kWh) — investigate the mapped exchanges {dominant['material_keys']}.")
    status = "REPRODUCED" if abs(total_gap / bm["value"]) <= 0.05 else "GAP_EXPLAINED"
    return {
        "benchmark_id": benchmark_id, "label": bm["label"], "status": status, "benchmark_total": bm["value"], "our_total": total_ours,
        "gap": total_gap, "relative_gap": total_gap / bm["value"], "components": comps, "explanation": explanation,
        "matching": benchmark_matching(ps, res, bm), "scenario_used": sc.model_dump(mode="json"), "source_ids": bm["source_ids"],
        "result_input_hash": res["input_hash"],
    }
