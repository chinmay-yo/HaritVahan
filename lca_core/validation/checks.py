"""Automated validation checks (P0.12; agents.md §8.2).

Each check returns PASS / WARN / FAIL / INFO with details and affected inputs. Validation never edits
source values; it reports.
"""
from __future__ import annotations

import datetime as dt
from typing import Any, Callable

from .. import reference, units as U
from ..calculation.engine import calculate
from ..domain.enums import DataStatus, ExclusionType
from ..domain.models import ProductSystem, Scenario
from ..provenance.rules import validate_exchange_provenance
from ..scenarios.resolver import clone_scenario, is_active, resolve
from .benchmarks import corridor_assessment, reproduce_benchmark

CHECK_CATALOGUE = {
    "UNITS": "Unit and dimensional consistency (factor denominators match quantity units; original→canonical conversions reproduce).",
    "MASS_BALANCE": "Bill-of-materials mass balance against declared cell/pack/product masses.",
    "QUANTITIES": "Non-negative, valid quantities and duplicate-exchange detection.",
    "PROVENANCE": "Every exchange has a provenance class and source, or an explicit unresolved status; Adapted/Proxy notes present.",
    "UNRESOLVED": "Unresolved exchanges are excluded with a warning — never treated as zero.",
    "CUT_OFF": "Cut-off exclusions are below ~1% of mass and GHG with evidence; design exclusions are listed.",
    "GRID_DIRECTION": "Grid-factor direction-of-change test (±10%): electricity contribution moves with the grid factor.",
    "MONOTONICITY": "Scenario monotonicity where physically expected (distance, recycled content, graphite route).",
    "ELECTRICITY_ACCOUNTING": "Electricity corrections applied (delivery losses, CH4/N2O, upstream) or flagged as omitted.",
    "CHARACTERISATION_BASIS": "Mixed characterisation bases among literature CO2e factors are flagged.",
    "SYNTHETIC": "Share of the result resting on synthetic inputs.",
    "SOURCES": "Source records are active, recently retrieved and licence-aware.",
    "PLAUSIBILITY": "Plausibility corridors and literature points (smoke checks, never calibration targets).",
    "BENCHMARK": "Reproduction of one published benchmark with matched scope; gap explained.",
    "RECONCILIATION": "Contributions reconcile to the headline total within tolerance.",
    "EOL_SEPARATION": "EOL extension is reported separately and does not alter the core total.",
}


def _check(cid: str, status: str, summary: str, details: list | dict | None = None, affected: list[str] | None = None) -> dict:
    return {"check_id": cid, "name": CHECK_CATALOGUE.get(cid, cid), "status": status, "summary": summary,
            "details": details or [], "affected": affected or []}


def _units(ps: ProductSystem, inv) -> dict:
    problems, affected = [], []
    lib = reference.factors()
    for e in ps.exchanges:
        q = e.quantity
        try:
            U.unit(q.canonical_unit)
            if q.original_unit:
                U.unit(q.original_unit)
        except U.UnitError as exc:
            problems.append(f"{e.exchange_id}: {exc}")
            affected.append(e.exchange_id)
            continue
        if q.mode == "LITERAL" and q.conversion_factor is not None and q.original_value is not None:
            recon = q.original_value * q.conversion_factor
            if abs(recon - q.canonical_value) > max(1e-6, abs(q.canonical_value) * 1e-5):
                problems.append(f"{e.exchange_id}: original {q.original_value} {q.original_unit} × {q.conversion_factor} ≠ canonical {q.canonical_value}")
                affected.append(e.exchange_id)
        if e.factor_id and not e.factor_id.startswith("ELECTRICITY:") and e.factor_id in lib:
            try:
                U.check_factor_applies(q.canonical_unit, lib[e.factor_id].unit)
            except U.UnitError as exc:
                problems.append(f"{e.exchange_id}: {exc}")
                affected.append(e.exchange_id)
    for w in inv.warnings:
        if w.get("code") == "UNIT_MISMATCH":
            problems.append(w["message"])
    # explicit conversion sanity: tCO2/MWh → kgCO2/kWh must be ×1
    if abs(U.convert_compound(0.675, "tCO2/MWh", "kgCO2/kWh") - 0.675) > 1e-12:
        problems.append("tCO2/MWh → kgCO2/kWh conversion is not a factor of 1")
    if problems:
        return _check("UNITS", "FAIL", f"{len(problems)} unit problem(s)", problems, affected)
    return _check("UNITS", "PASS", "All units known; factor denominators match quantities; original values reproduce canonical values.")


def _mass_balance(ps: ProductSystem, scenario: Scenario) -> dict:
    """Mass of the scenario's own inventory: alternatives that are inactive in it (e.g. India-made materials) are not counted."""
    dm = ps.declared_masses
    tol = dm.mass_balance_tolerance_pct
    details = []
    worst = "PASS"

    def mass_of(scope_groups: set[str]) -> float:
        tot = 0.0
        for e in ps.exchanges:
            if not is_active(e, scenario.settings):
                continue
            if e.component_group in scope_groups and e.quantity.mode == "LITERAL" and e.quantity.canonical_unit == "kg":
                tot += float(e.quantity.canonical_value)
        return tot

    if dm.cell_mass_kg_per_fu:
        m = mass_of({"cell"})
        diff = 100 * (m - dm.cell_mass_kg_per_fu) / dm.cell_mass_kg_per_fu
        st = "PASS" if abs(diff) <= tol else ("WARN" if abs(diff) <= 2 * tol else "FAIL")
        details.append({"scope": "cell", "declared_kg": dm.cell_mass_kg_per_fu, "inventory_kg": m, "difference_pct": diff, "status": st,
                        "note": "Included + logged excluded (cut-off) masses."})
        worst = max(worst, st, key=["PASS", "WARN", "FAIL"].index)
    if dm.pack_mass_kg_per_fu:
        m = mass_of({"cell", "pack"})
        diff = 100 * (m - dm.pack_mass_kg_per_fu) / dm.pack_mass_kg_per_fu
        st = "PASS" if abs(diff) <= tol else ("WARN" if abs(diff) <= 2 * tol else "FAIL")
        details.append({"scope": "pack", "declared_kg": dm.pack_mass_kg_per_fu, "inventory_kg": m, "difference_pct": diff, "status": st,
                        "note": "Includes design-excluded coolant and cut-off flows (all logged)."})
        worst = max(worst, st, key=["PASS", "WARN", "FAIL"].index)
    if dm.product_mass_kg:
        groups = {e.component_group for e in ps.exchanges if e.flow_category.value in ("MATERIAL", "COMPONENT")}
        m = mass_of(groups)
        diff = 100 * (m - dm.product_mass_kg) / dm.product_mass_kg
        st = "PASS" if abs(diff) <= tol else "FAIL"
        details.append({"scope": "product", "declared_kg": dm.product_mass_kg, "inventory_kg": m, "difference_pct": diff, "status": st})
        worst = max(worst, st, key=["PASS", "WARN", "FAIL"].index)
    if not details:
        return _check("MASS_BALANCE", "INFO", "No declared masses — mass balance not applicable.")
    return _check("MASS_BALANCE", worst, "; ".join(f"{d['scope']}: {d['difference_pct']:+.2f}%" for d in details), details,
                  [] if worst == "PASS" else [d["scope"] for d in details if d["status"] != "PASS"])


def _quantities(ps: ProductSystem) -> dict:
    problems, warns, affected = [], [], []
    seen = {}
    for e in ps.exchanges:
        q = e.quantity
        if q.mode == "LITERAL" and (q.canonical_value is None or q.canonical_value < 0):
            problems.append(f"{e.exchange_id}: negative or missing quantity")
            affected.append(e.exchange_id)
        key = (e.process_id, e.flow_name, tuple(sorted((e.active_when or {}).items())))
        if key in seen:
            warns.append(f"{e.exchange_id}: duplicates {seen[key]} (same process, flow and condition)")
            affected.append(e.exchange_id)
        seen[key] = e.exchange_id
    if problems:
        return _check("QUANTITIES", "FAIL", f"{len(problems)} invalid quantity(ies)", problems + warns, affected)
    if warns:
        return _check("QUANTITIES", "WARN", f"{len(warns)} possible duplicate(s)", warns, affected)
    return _check("QUANTITIES", "PASS", "All literal quantities non-negative; no duplicate exchanges.")


def _provenance(ps: ProductSystem) -> dict:
    issues = [i for e in ps.exchanges for i in validate_exchange_provenance(e)]
    fails = [i for i in issues if i.severity == "FAIL"]
    det = [{"exchange_id": i.exchange_id, "severity": i.severity, "code": i.code, "message": i.message} for i in issues]
    if fails:
        return _check("PROVENANCE", "FAIL", f"{len(fails)} provenance rule violation(s)", det, sorted({i.exchange_id for i in fails}))
    if issues:
        return _check("PROVENANCE", "WARN", f"{len(issues)} provenance warning(s)", det, sorted({i.exchange_id for i in issues}))
    return _check("PROVENANCE", "PASS", "Every exchange carries a provenance class and source or an explicit unresolved status.")


def _cut_off(ps: ProductSystem, result: dict) -> dict:
    det, fails = [], []
    for x in result["excluded"]:
        e = next(e for e in ps.exchanges if e.exchange_id == x["exchange_id"])
        entry = dict(x)
        if e.exclusion.type == ExclusionType.CUT_OFF:
            ok_mass = x["mass_share_pct"] is not None and x["mass_share_pct"] < 1.0
            ok_ev = bool(e.exclusion.evidence_source_ids)
            entry["compliant"] = ok_mass and ok_ev
            if not entry["compliant"]:
                fails.append(e.exchange_id)
        else:
            entry["compliant"] = True
            entry["note"] = "Design/representative-system exclusion — listed for reviewer confirmation (not a cut-off)."
        det.append(entry)
    total_cut = sum(x["mass_share_pct"] or 0 for x in result["excluded"] if x["type"] == "CUT_OFF")  # % of product mass
    if fails:
        return _check("CUT_OFF", "FAIL", f"{len(fails)} cut-off exclusion(s) exceed 1% of mass or lack evidence", det, fails)
    design = [x for x in result["excluded"] if x["type"] == "DESIGN"]
    st = "WARN" if design else "PASS"
    return _check("CUT_OFF", st, f"{len(result['excluded'])} logged exclusion(s); cut-off flows total {total_cut:.2f}% of product mass (each <1%)"
                  + (f"; {len(design)} design exclusion(s) for reviewer confirmation" if design else ""), det,
                  [x["exchange_id"] for x in design])


def _direction(ps: ProductSystem, sc: Scenario, base: dict) -> dict:
    def elec(res):
        return sum(r["value"] for r in res["contributions"]["by_exchange"] if r["flow_category"] == "ELECTRICITY")
    grid_params = [p["param_id"] for p in base["parameters_used"] if p["param_id"] in
                   ("grid_ef_gen_IN", "grid_ef_CN", "grid_ef_DE_benchmark", "user_low_carbon_factor_IN")]
    if not grid_params:
        return _check("GRID_DIRECTION", "INFO", "No electricity exchange active in this scenario.")
    vals = {p["param_id"]: p["value"] for p in base["parameters_used"]}
    lo = calculate(resolve(ps, sc, extra_param_overrides={g: vals[g] * 0.9 for g in grid_params}))
    hi = calculate(resolve(ps, sc, extra_param_overrides={g: vals[g] * 1.1 for g in grid_params}))
    e_lo, e_mid, e_hi = elec(lo), elec(base), elec(hi)
    ok = e_lo <= e_mid <= e_hi and lo["total"]["value"] <= base["total"]["value"] <= hi["total"]["value"]
    det = {"grid_parameters": grid_params, "electricity_minus10pct": e_lo, "electricity_base": e_mid, "electricity_plus10pct": e_hi,
           "total_minus10pct": lo["total"]["value"], "total_base": base["total"]["value"], "total_plus10pct": hi["total"]["value"]}
    if e_mid == 0:
        return _check("GRID_DIRECTION", "INFO", "Electricity contribution is zero in this scenario.", det)
    return _check("GRID_DIRECTION", "PASS" if ok else "FAIL",
                  "Lower grid factor never increases, higher never decreases, electricity GHG" if ok else "Direction-of-change violated", det)


def _monotonicity(ps: ProductSystem, sc: Scenario, base: dict) -> dict:
    tests: list[tuple[str, dict[str, float], Callable[[dict, dict], bool], str]] = []
    pvals = {p["param_id"]: p["value"] for p in base["parameters_used"]}

    def stage(res, key):
        return next((s["value"] for s in res["contributions"]["by_stage"] if s["key"] == key), 0.0)

    if "sea_distance_km" in pvals:
        tests.append(("Sea distance +10% → logistics GHG does not fall", {"sea_distance_km": pvals["sea_distance_km"] * 1.1},
                      lambda a, b: stage(b, "INBOUND_LOGISTICS") >= stage(a, "INBOUND_LOGISTICS") - 1e-12, "INBOUND_LOGISTICS"))
    if "recycled_al_share" in pvals:
        tests.append(("Recycled aluminium share +0.2 → materials GHG does not rise", {"recycled_al_share": min(1.0, pvals["recycled_al_share"] + 0.2)},
                      lambda a, b: b["total"]["value"] <= a["total"]["value"] + 1e-12, "TOTAL"))
    if "graphite_synthetic_share" in pvals:
        tests.append(("Synthetic graphite share → 1.0 does not lower graphite GHG", {"graphite_synthetic_share": 1.0},
                      lambda a, b: b["total"]["value"] >= a["total"]["value"] - 1e-12, "TOTAL"))
    if "cell_energy_intensity" in pvals:
        tests.append(("Cell energy intensity +10% → total does not fall", {"cell_energy_intensity": pvals["cell_energy_intensity"] * 1.1},
                      lambda a, b: b["total"]["value"] >= a["total"]["value"] - 1e-12, "TOTAL"))
    det, failed = [], []
    for name, ov, pred, scope in tests:
        res = calculate(resolve(ps, sc, extra_param_overrides=ov))
        ok = pred(base, res)
        det.append({"test": name, "override": ov, "ok": ok, "base_total": base["total"]["value"], "test_total": res["total"]["value"]})
        if not ok:
            failed.append(name)
    if not tests:
        return _check("MONOTONICITY", "INFO", "No monotonicity tests applicable.")
    return _check("MONOTONICITY", "FAIL" if failed else "PASS", f"{len(tests) - len(failed)}/{len(tests)} monotonicity tests passed", det, failed)


def _electricity(result: dict) -> dict:
    flags, det = [], []
    for loc, info in result["electricity"].items():
        det.append({"location": loc, **info})
        for f in info.get("flags", []) or []:
            flags.append(f"{loc}: {f}")
        if info.get("label", "").startswith("India — user-defined"):
            flags.append(f"{loc}: USER_ASSUMPTION")
    if any("INCOMPLETE" in f or "OMITTED" in f for f in flags):
        return _check("ELECTRICITY_ACCOUNTING", "WARN", "Electricity accounting incomplete in this scenario: " + ", ".join(flags), det)
    if flags:
        return _check("ELECTRICITY_ACCOUNTING", "WARN", "Electricity factor includes a user assumption: " + ", ".join(flags), det)
    return _check("ELECTRICITY_ACCOUNTING", "PASS", "Delivery-loss adjustment, CH4/N2O and upstream fuel chain applied; edition, FY and units recorded.", det)


def _basis(result: dict) -> dict:
    rows = result["contributions"]["by_characterisation_basis"]
    if len(rows) > 1:
        return _check("CHARACTERISATION_BASIS", "WARN", f"{len(rows)} characterisation-basis families among factors (literature CO2e reported under different GWP sets; not re-characterised)",
                      [{"basis": r["key"], "value": r["value"], "share": r["share"]} for r in rows])
    return _check("CHARACTERISATION_BASIS", "PASS", "Single characterisation basis.")


def _synthetic(ps: ProductSystem, result: dict) -> dict:
    sh = result["synthetic_share"]
    if ps.synthetic or sh > 0:
        return _check("SYNTHETIC", "WARN", f"Result rests {sh:.0%} on SYNTHETIC inputs — illustrative schema demonstration, not a result.",
                      [{"synthetic_share": sh, "assumption_share": result["assumption_share"]}])
    return _check("SYNTHETIC", "PASS", f"No synthetic inputs. {result['assumption_share']:.1%} of the result rests on stated assumptions (labelled).",
                  [{"synthetic_share": sh, "assumption_share": result["assumption_share"]}])


def _sources(ps: ProductSystem, today: dt.date | None = None) -> dict:
    today = today or dt.date(2026, 12, 13)
    reg = reference.sources()
    used = set()
    for e in ps.exchanges:
        used.update(e.source_ids)
    for f in reference.factors().values():
        used.update(f.source_ids)
    missing = sorted(s for s in used if s not in reg)
    det, warns, fails = [], [], list(missing)
    for sid in sorted(used - set(missing)):
        s = reg[sid]
        age = (today - dt.date.fromisoformat(s.retrieved_at[:10])).days
        st = "OK"
        if s.status != "ACTIVE":
            fails.append(sid)
            st = s.status
        elif age > 365:
            warns.append(sid)
            st = "STALE"
        det.append({"source_id": sid, "status": st, "retrieved_at": s.retrieved_at, "age_days": age, "licence": s.licence,
                    "redistribution_allowed": s.redistribution_allowed})
    if fails:
        return _check("SOURCES", "FAIL", f"{len(fails)} source(s) missing or inactive", det, fails)
    if warns:
        return _check("SOURCES", "WARN", f"{len(warns)} source(s) retrieved more than a year ago", det, warns)
    return _check("SOURCES", "PASS", f"{len(det)} sources active and retrieved within the last year; licence status recorded.", det)


def _plausibility(ps: ProductSystem, result: dict) -> dict:
    if ps.type.value != "BATTERY_PACK":
        return _check("PLAUSIBILITY", "INFO", "No published corridor for this product system.")
    entries = corridor_assessment(ps, result)
    outside = [e for e in entries if e["kind"] == "CORRIDOR" and not e["inside"]]
    drivers = [f"{r['flow_name']} ({r['value']:.1f})" for r in result["contributions"]["by_exchange"] if r["scope_level"] == "CELL"][:4]
    for e in entries:
        if e["kind"] == "CORRIDOR" and not e["inside"]:
            e["investigation"] = ("Outside the corridor — investigate, do not tune. Largest cell-level drivers: " + "; ".join(drivers) +
                                  ". Corridor reflects a global production mix; this scenario's electricity: " +
                                  ", ".join(f"{k}→{v.get('resolved_location')}" for k, v in result['electricity'].items()) + ".")
    if outside:
        return _check("PLAUSIBILITY", "WARN", f"Cell-level result outside {len(outside)} corridor(s) — explained, not adjusted", entries,
                      [e["benchmark_id"] for e in outside])
    return _check("PLAUSIBILITY", "PASS", "Inside all applicable corridors.", entries)


def run_validation(ps: ProductSystem, scenario: Scenario, *, include_benchmark: bool = True) -> dict[str, Any]:
    inv = resolve(ps, scenario)
    base = calculate(inv)
    checks = [
        _units(ps, inv),
        _mass_balance(ps, scenario),
        _quantities(ps),
        _provenance(ps),
        _check("UNRESOLVED", "WARN" if base["unresolved"] else "PASS",
               f"{len(base['unresolved'])} unresolved exchange(s) excluded from the total (not zero)" if base["unresolved"] else "No unresolved exchanges.",
               base["unresolved"], [u["exchange_id"] for u in base["unresolved"]]),
        _cut_off(ps, base),
        _direction(ps, scenario, base),
        _monotonicity(ps, scenario, base),
        _electricity(base),
        _basis(base),
        _synthetic(ps, base),
        _sources(ps),
        _plausibility(ps, base),
        _check("RECONCILIATION", "PASS" if base["reconciliation"]["ok"] else "FAIL",
               f"Σ contributions = {base['reconciliation']['sum_of_contributions']:.6f}; total = {base['total']['value']:.6f}", base["reconciliation"]),
    ]
    eol_sc = clone_scenario(scenario, settings={"eol_enabled": True})
    eol_res = calculate(resolve(ps, eol_sc))
    sep_ok = abs(eol_res["total"]["value"] - base["total"]["value"]) < 1e-9 and eol_res["eol_extension"] is not None
    checks.append(_check("EOL_SEPARATION", "PASS" if sep_ok else "FAIL",
                         "Enabling the EOL extension leaves the core total unchanged; extension reported separately." if sep_ok else "EOL altered the core total",
                         {"core_without_eol": base["total"]["value"], "core_with_eol_enabled": eol_res["total"]["value"],
                          "eol_net": eol_res["eol_extension"]["net"] if eol_res["eol_extension"] else None}))
    if include_benchmark:
        bms = [b for b in reference.benchmarks() if b["kind"] == "REPRODUCTION" and b.get("applies_to_product_system") == ps.product_system_id]
        if bms:
            rep = reproduce_benchmark(ps, scenario, bms[0]["benchmark_id"])
            st = "PASS" if rep["status"] == "REPRODUCED" else "WARN"
            checks.append(_check("BENCHMARK", st, f"{rep['label']}: ours {rep['our_total']:.1f} vs {rep['benchmark_total']:.1f} kgCO2e/kWh "
                                 f"({rep['relative_gap']:+.1%}) — {rep['status'].replace('_', ' ').lower()}", rep))
        else:
            checks.append(_check("BENCHMARK", "INFO", "No reproduction benchmark defined for this product system; see plausibility corridors."))
    counts = {s: sum(1 for c in checks if c["status"] == s) for s in ("PASS", "WARN", "FAIL", "INFO")}
    overall = "FAIL" if counts["FAIL"] else ("WARN" if counts["WARN"] else "PASS")
    return {"overall": overall, "counts": counts, "checks": checks, "input_hash": base["input_hash"],
            "scenario_id": scenario.scenario_id, "product_system_id": ps.product_system_id}
