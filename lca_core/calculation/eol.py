"""End-of-life extension — reported separately, never added to the cradle-to-gate total (P0.2).

Convention: avoided burden with net-scrap correction (EN 15804 Module D-style).
  process = f × core_total                       (f from Gutsch & Leker 2024: 5–10%)
  credit_m = −max(0, recovered_m − recycled_input_m) × (EF_primary,m − EF_secondary,m)
Credits are claimed only where both primary and secondary factors are sourced (aluminium, steel).
"""
from __future__ import annotations

from typing import Any

from .. import reference
from ..scenarios.resolver import ResolvedInventory


def _recovery(option_id: str) -> dict:
    for o in reference.eol()["recovery_options"]:
        if o["option_id"] == option_id:
            return o
    raise ValueError(f"Unknown EOL recovery option '{option_id}'")


def calculate_eol(inv: ResolvedInventory, core_result: dict) -> dict[str, Any]:
    cfg = reference.eol()
    rec = _recovery(inv.settings.eol_recovery_option)
    r = float(rec["value"])
    pe = cfg["process_emissions"]
    f_lo, f_hi = float(pe["low"]), float(pe["high"])
    f_base = (f_lo + f_hi) / 2
    core = core_result["total"]["value"]
    process = f_base * core

    al_primary = reference.factors()["EF-AL-IAI"].components[0].value.const
    credits = []
    lines = []
    credit_rules = {}
    for c in cfg["credits"]:
        prim = c.get("primary_value", al_primary)
        for mk in c["material_keys"]:
            credit_rules[mk] = (c["label"], float(prim), float(c["secondary_value"]), c["source_ids"])
    recycled_share = {"aluminium": inv.params.get("recycled_al_share").value if "recycled_al_share" in inv.params else 0.0,
                      "steel": inv.params.get("recycled_steel_share").value if "recycled_steel_share" in inv.params else 0.0}
    total_credit = 0.0
    for re_ in inv.included():
        e = re_.exchange
        mk = e.material_key
        if mk not in credit_rules or re_.quantity_unit != "kg":
            continue
        label, prim, sec, srcs = credit_rules[mk]
        # Prefer the exchange's own primary-aluminium factor (consistent with the core inventory).
        if mk.startswith("aluminium") and re_.factor:
            own = next((cpt for cpt in re_.factor.components if cpt.component_id == "primary"), None)
            if own is not None:
                prim = float(own.const)
        mass = float(re_.quantity_value)
        recovered = mass * r
        recycled_input = mass * recycled_share.get(mk, 0.0) if (re_.factor and any(cpt.weight_param for cpt in re_.factor.components)) else 0.0
        net = max(0.0, recovered - recycled_input)
        credit = -net * (prim - sec)
        total_credit += credit
        lines.append({"exchange_id": e.exchange_id, "flow_name": e.flow_name, "material_key": mk, "mass_kg": mass, "recovery_rate": r,
                      "recovered_kg": recovered, "recycled_input_kg": recycled_input, "net_scrap_kg": net,
                      "primary_factor": prim, "secondary_factor": sec, "credit": credit, "rule": label, "source_ids": srcs})
    credits = lines
    net = process + total_credit
    return {
        "label": "End-of-life extension (separate — NOT included in the cradle-to-gate total)",
        "convention": cfg["convention"],
        "recovery_option": rec,
        "process_emissions": {"value": process, "low": f_lo * core, "high": f_hi * core, "fraction_base": f_base,
                              "fraction_range": [f_lo, f_hi], "source_ids": pe["source_ids"], "note": pe["note"]},
        "credits": credits,
        "credits_total": total_credit,
        "net": net,
        "not_credited": cfg["not_credited"],
        "double_counting_guard": "Net-scrap correction: recycled input already credited in the core inventory is subtracted before crediting recovered scrap.",
        "core_total_unchanged": core,
    }
