"""Deterministic cradle-to-gate GWP100 engine.

    GHG_s = Σ_i A_{i,s} × EF_{i,s}

A is the canonical quantity of exchange i in scenario s; EF is the sum of its characterised factor
components (kg gas per unit × AR6 GWP100). Unit compatibility is checked before calculation; missing
factors or quantities raise explicit warnings and are excluded — never zero. Contributions reconcile to
the headline total within a stated tolerance.
"""
from __future__ import annotations

import datetime as dt
from collections import defaultdict
from typing import Any

from .. import ENGINE_NAME, ENGINE_VERSION, METHOD_ID, METHOD_LABEL, PEDIGREE_VERSION, reference
from ..domain.enums import CORE_STAGES, STAGE_LABELS, DataStatus, ProvenanceClass, Stage
from ..hashing import sha256_of
from ..scenarios.resolver import ResolvedInventory, component_ef, component_gas_amount

TOLERANCE_ABS = 1e-9

PROVENANCE_SHARE_METHOD = (
    "Share(class) = Σ positive characterised contributions attributed to the class ÷ Σ all positive contributions "
    "inside the core cradle-to-gate boundary. Attribution is made at the factor-component level: the effective class "
    "of a component is the least India-specific of the exchange class and the component class (e.g. the coal fuel-chain "
    "uplift inside an Indian Adapted electricity exchange counts as Global Proxy). Negative contributions (credits) are "
    "reported separately and never enter the denominator. Row counts are never used."
)
FACTOR_ORIGIN_METHOD = (
    "Emission-factor origin (ADR-0016): the same positive contributions grouped by the class of the emission-factor component "
    "alone (its own class, else the factor's provenance hint), ignoring where the quantity came from. It answers 'how much of the "
    "footprint is computed with Indian emission data?' and never replaces the inventory provenance share above, which needs "
    "Indian evidence for both the quantity and the factor."
)


class CalculationError(RuntimeError):
    pass


def input_hash(inv: ResolvedInventory) -> str:
    payload = {
        "product_system": inv.product_system.model_dump(mode="json"),
        "scenario": inv.scenario.model_dump(mode="json"),
        "params": {k: v.value for k, v in sorted(inv.params.items())},
        "factor_library": reference.factor_library_version(),
        "electricity_model": reference.electricity()["model_version"],
        "method": METHOD_ID,
        "engine": ENGINE_VERSION,
    }
    return sha256_of(payload)


def basis_family(basis: str) -> str:
    b = basis.lower()
    if "ar6" in b:
        return "IPCC AR6 GWP100"
    if "ar5" in b:
        return "IPCC AR5 (life-cycle medians)"
    if "ipcc 2001" in b:
        return "IPCC 2001 GWP100 (EF 3.0)"
    if "recipe" in b:
        return "ReCiPe 2016 (H) climate change"
    if "ecoinvent" in b:
        return "ecoinvent-based, as reported"
    if b.startswith("co2"):
        return "CO2 only (GWP = 1)"
    if "user" in b:
        return "User-declared"
    return "As reported (basis unspecified)"


def _share(v: float, total: float) -> float:
    return (v / total) if total else 0.0


def calculate(inv: ResolvedInventory, *, include_eol: bool | None = None) -> dict[str, Any]:
    ps = inv.product_system
    params = inv.params
    rows: list[dict] = []
    core_total = 0.0
    positive_total = 0.0
    negative_total = 0.0
    by_stage: dict[str, float] = defaultdict(float)
    by_group: dict[str, float] = defaultdict(float)
    by_material: dict[str, float] = defaultdict(float)
    by_flow: dict[str, float] = defaultdict(float)
    by_scope: dict[str, float] = defaultdict(float)
    by_prov: dict[str, float] = defaultdict(float)
    by_origin: dict[str, float] = defaultdict(float)   # emission-factor origin only (ADR-0016)
    by_status: dict[str, float] = defaultdict(float)
    by_gas: dict[str, dict] = defaultdict(lambda: {"gas_amount_kg": 0.0, "co2e": 0.0})
    by_basis: dict[str, float] = defaultdict(float)
    stage_members: dict[str, list[str]] = defaultdict(list)
    warnings: list[dict] = list(inv.warnings)
    cell_subtotal = 0.0
    cell_materials_subtotal = 0.0

    for re_ in inv.exchanges:
        if re_.status != "INCLUDED":
            continue
        e = re_.exchange
        if e.stage not in CORE_STAGES:
            raise CalculationError(f"{e.exchange_id}: stage {e.stage} is outside the core boundary and cannot enter the core total")
        A = float(re_.quantity_value)
        if A < 0:
            raise CalculationError(f"{e.exchange_id}: negative quantity {A} is not allowed in the core inventory")
        comps_out = []
        ex_total = 0.0
        for c in re_.factor.components:
            ef = component_ef(c, params)
            val = A * ef
            gas_amt = A * component_gas_amount(c, params)
            comps_out.append({
                "component_id": c.component_id, "label": c.label, "gas": c.gas, "unit": c.unit,
                "ef_kgco2e_per_unit": ef, "gas_amount_kg": gas_amt, "gwp": c.gwp, "value": val,
                "provenance_class": c.provenance_class, "factor_origin": c.factor_origin, "source_ids": c.source_ids,
                "characterisation_basis": c.characterisation_basis,
            })
            ex_total += val
            if val >= 0:
                by_prov[c.provenance_class] += val
                by_origin[c.factor_origin] += val
                positive_total += val
            else:
                negative_total += val
            by_gas[c.gas]["gas_amount_kg"] += gas_amt
            by_gas[c.gas]["co2e"] += val
            by_basis[basis_family(c.characterisation_basis)] += val
        core_total += ex_total
        st = e.stage.value
        by_stage[st] += ex_total
        stage_members[st].append(e.exchange_id)
        by_group[e.component_group] += ex_total
        by_material[e.material_key or e.flow_name] += ex_total
        by_flow[e.flow_category.value] += ex_total
        by_scope[e.scope_level.value] += ex_total
        by_status[e.data_status.value] += ex_total
        if e.scope_level.value == "CELL":
            cell_subtotal += ex_total
            if e.flow_category.value in ("MATERIAL", "COMPONENT"):
                cell_materials_subtotal += ex_total
        rows.append({
            "exchange_id": e.exchange_id, "flow_name": e.flow_name, "process_name": e.process_name, "stage": st,
            "component_group": e.component_group, "material_key": e.material_key, "scope_level": e.scope_level.value,
            "flow_category": e.flow_category.value, "provenance_class": re_.provenance_class, "data_status": e.data_status.value,
            "quantity": A, "unit": re_.quantity_unit, "factor_id": re_.factor.factor_id, "factor_name": re_.factor.name,
            "ef_total_kgco2e_per_unit": (ex_total / A) if A else 0.0, "value": ex_total, "components": comps_out,
            "source_ids": sorted(set(e.source_ids) | set(re_.factor.source_ids)), "aggregates_stages": [s.value for s in e.aggregates_stages],
        })

    recon_sum = sum(r["value"] for r in rows)
    recon_ok = abs(recon_sum - core_total) <= max(TOLERANCE_ABS, abs(core_total) * 1e-12)
    if not recon_ok:
        raise CalculationError("Contributions do not reconcile to the headline total")

    def table(d: dict[str, float], label_fn=lambda k: k) -> list[dict]:
        return sorted(({"key": k, "label": label_fn(k), "value": v, "share": _share(v, core_total)} for k, v in d.items()),
                      key=lambda r: -abs(r["value"]))

    stage_rows = []
    for s in CORE_STAGES:
        k = s.value
        v = by_stage.get(k, 0.0)
        note = None
        if s == Stage.RAW_MATERIAL_EXTRACTION:
            note = "Represented inside aggregated cradle-to-gate material datasets (reported with material processing)."
        unresolved_here = [r.exchange_id for r in inv.exchanges if r.status == "UNRESOLVED" and r.exchange.stage == s]
        if unresolved_here:
            note = (note + " " if note else "") + f"Unresolved exchange(s) excluded: {', '.join(unresolved_here)}."
        stage_rows.append({"key": k, "label": STAGE_LABELS[s], "value": v, "share": _share(v, core_total),
                           "exchange_ids": stage_members.get(k, []), "note": note})

    prov_rows = [{"key": c.value, "label": c.value.replace("_", " ").title(), "value": by_prov.get(c.value, 0.0),
                  "share": _share(by_prov.get(c.value, 0.0), positive_total)} for c in ProvenanceClass]
    origin_rows = [{"key": c.value, "label": c.value.replace("_", " ").title(), "value": by_origin.get(c.value, 0.0),
                    "share": _share(by_origin.get(c.value, 0.0), positive_total)} for c in ProvenanceClass]

    excluded, unresolved, inactive = [], [], []
    # Cut-off shares are expressed against the mass of the product delivered per functional unit
    # (pack mass for battery packs, product mass for powertrains).
    product_mass = ps.declared_masses.pack_mass_kg_per_fu or ps.declared_masses.product_mass_kg
    for re_ in inv.exchanges:
        e = re_.exchange
        if re_.status == "EXCLUDED":
            mass = re_.quantity_value if re_.quantity_unit == "kg" else None
            excluded.append({"exchange_id": e.exchange_id, "flow_name": e.flow_name, "type": e.exclusion.type.value,
                             "reason": e.exclusion.reason, "evidence_source_ids": e.exclusion.evidence_source_ids,
                             "mass_kg": mass, "reference_mass_kg": product_mass,
                             "mass_share_pct": (100 * mass / product_mass) if (mass is not None and product_mass) else None})
        elif re_.status == "UNRESOLVED":
            unresolved.append({"exchange_id": e.exchange_id, "flow_name": e.flow_name, "stage": e.stage.value, "reason": re_.reason})
            warnings.append({"code": "UNRESOLVED_EXCLUDED", "exchange_id": e.exchange_id,
                             "message": f"{e.flow_name}: unresolved — excluded from the total (not treated as zero). {re_.reason}"})
        elif re_.status == "INACTIVE":
            inactive.append({"exchange_id": e.exchange_id, "flow_name": e.flow_name, "reason": re_.reason})

    synthetic_share = _share(by_status.get(DataStatus.SYNTHETIC.value, 0.0), core_total)
    assumption_share = _share(by_status.get(DataStatus.ASSUMPTION.value, 0.0), core_total)
    if ps.synthetic or synthetic_share > 0:
        warnings.append({"code": "SYNTHETIC_DATA", "message": f"Result rests {synthetic_share:.0%} on SYNTHETIC inputs — illustrative only, not a result."})

    fu = ps.functional_unit
    result: dict[str, Any] = {
        "kind": "DETERMINISTIC",
        "engine": {"name": ENGINE_NAME, "version": ENGINE_VERSION, "adapter": "native-matrix"},
        "method": {"id": METHOD_ID, "label": METHOD_LABEL, "gwp": reference.gwp()["factors"]},
        "pedigree_version": PEDIGREE_VERSION,
        "factor_library_version": reference.factor_library_version(),
        "electricity_model_version": reference.electricity()["model_version"],
        "input_hash": input_hash(inv),
        "calculated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "product_system": {"id": ps.product_system_id, "type": ps.type.value, "name": ps.name, "chemistry": ps.chemistry, "synthetic": ps.synthetic},
        "scenario": {"id": inv.scenario.scenario_id, "name": inv.scenario.name, "kind": inv.scenario.kind,
                     "settings": inv.settings.model_dump(mode="json"), "parameter_overrides": inv.scenario.parameter_overrides},
        "functional_unit": fu.model_dump(mode="json"),
        "boundary": ps.boundary.model_dump(mode="json"),
        "total": {"value": core_total, "unit": "kgCO2e", "per": fu.description, "label": "Core cradle-to-gate GWP100"},
        "cell_level_subtotal": cell_subtotal if ps.type.value == "BATTERY_PACK" else None,
        "cell_materials_subtotal": cell_materials_subtotal if ps.type.value == "BATTERY_PACK" else None,
        "per_kg": None,
        "contributions": {
            "by_exchange": sorted(rows, key=lambda r: -abs(r["value"])),
            "by_stage": stage_rows,
            "by_group": table(by_group),
            "by_material": table(by_material),
            "by_flow_category": table(by_flow),
            "by_scope_level": table(by_scope),
            "by_data_status": table(by_status),
            "by_gas": sorted(({"key": g, "gas_amount_kg": v["gas_amount_kg"], "value": v["co2e"], "share": _share(v["co2e"], core_total)}
                              for g, v in by_gas.items()), key=lambda r: -r["value"]),
            "by_characterisation_basis": table(by_basis),
            "by_provenance": prov_rows,
            "by_factor_origin": origin_rows,
        },
        "provenance_share_method": PROVENANCE_SHARE_METHOD,
        "factor_origin_method": FACTOR_ORIGIN_METHOD,
        "positive_total": positive_total,
        "negative_total": negative_total,
        "synthetic_share": synthetic_share,
        "assumption_share": assumption_share,
        "excluded": excluded,
        "unresolved": unresolved,
        "inactive": inactive,
        "electricity": inv.electricity,
        "parameters_used": [
            {"param_id": p.param_id, "label": p.label, "value": p.value, "unit": p.unit, "data_status": p.data_status,
             "origin": p.origin, "baseline_value": p.baseline_value, "source_ids": p.source_ids,
             "uncertainty": p.uncertainty.model_dump(mode="json", exclude_none=True)} for p in inv.params.values()
        ],
        "reconciliation": {"sum_of_contributions": recon_sum, "total": core_total, "abs_diff": abs(recon_sum - core_total),
                           "tolerance": TOLERANCE_ABS, "ok": recon_ok},
        "warnings": warnings,
        "blended_framework": by_prov.get(ProvenanceClass.INDIAN_PRIMARY.value, 0.0) < positive_total,
        "eol_extension": None,
    }
    if fu.per_kg_reporting and ps.declared_masses.product_mass_kg:
        m = ps.declared_masses.product_mass_kg
        result["per_kg"] = {"value": core_total / m, "unit": "kgCO2e/kg", "mass_kg": m,
                            "note": "Separately reported per-kg value (mass from declared product mass)."}
    want_eol = inv.settings.eol_enabled if include_eol is None else include_eol
    if want_eol:
        from .eol import calculate_eol
        result["eol_extension"] = calculate_eol(inv, result)
    return result
