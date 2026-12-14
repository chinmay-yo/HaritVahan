"""Component network for one car (cars module), in the same shape as the supply-chain network (ADR-0013).

An in-tree rooted at a 'Lifetime total' gate:

    components ──> Powertrain / Body and chassis / Interior and electrics ──> Vehicle production ──┐
    assembly plant, fluids ─────────────────────────────────────────────────> Vehicle production ──┤
    use-phase parts (power plants, grid losses... or tailpipe, crude oil...) ──> Use phase ──────────┼──> Lifetime total
    replacement tyres, 12 V batteries, oil ───────────────────────────────────> Maintenance ─────────┘

Each node adds its own contribution to what flows in, so every link carries the embodied CO2e of its source and the
gate equals the car's lifetime total. Values come from model.vehicle_result; nothing new is calculated here.
"""
from __future__ import annotations

from typing import Any

from .model import POWERTRAIN_LABEL, Vehicle, assembly_per_vehicle, central_parameters, grid_today, materials, pack_factors, vehicle_result

GROUP_HUBS = {"powertrain": "Powertrain and battery", "body": "Body and chassis", "interior": "Interior and electrics"}
USE_LABELS = {
    "plant_co2": ("Power-plant CO₂", "Coal and gas combustion at the generating station"),
    "plant_non_co2": ("Power-plant CH₄ and N₂O", "Non-CO₂ gases from combustion"),
    "fuel_chain": ("Fuel supply to power plants", "Mining, gas supply and plant construction"),
    "grid_losses": ("Grid losses", "Transmission and distribution losses"),
    "charging_losses": ("Charging losses", "Energy lost between the socket and the battery"),
    "solar_pv": ("Rooftop solar", "Life-cycle emissions of the solar panels"),
    "tailpipe_co2": ("Tailpipe CO₂", "Fossil carbon burnt in the engine"),
    "tailpipe_non_co2": ("Tailpipe CH₄ and N₂O", "Non-CO₂ gases from combustion"),
    "fuel_supply": ("Fuel supply", "Extraction, refining or gas processing, and distribution"),
    "ethanol_supply": ("Ethanol for E20", "Growing, fermenting and distilling the 20% ethanol share"),
}
MAINT_LABELS = {"tyres": "Replacement tyres", "battery_12v": "12 V batteries", "oil_fluids": "Engine oil and fluids"}



def indian_grouping(n: float) -> str:
    """Whole number with Indian digit grouping (1,50,000), matching the workbench's en-IN display."""
    s = f"{int(round(abs(n)))}"
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ("-" if n < 0 else "") + ",".join(parts + [tail])

def _node(nid: str, kind: str, label: str, value: float | None, target: str | None, *, title: str | None = None, subtitle: str | None = None,
          provenance: str | None = None, status: str = "INCLUDED", data_status: str | None = None, region: str = "IN",
          region_label: str = "India", reason: str | None = None, sources: list[str] | None = None, stage: str | None = None) -> dict[str, Any]:
    return {"id": nid, "kind": kind, "label": label, "title": title, "subtitle": subtitle, "exchange_id": None, "stage": stage,
            "status": status, "value": value, "throughput": 0.0, "share": None, "provenance_class": provenance, "data_status": data_status,
            "region": region, "region_label": region_label, "mode": None, "route": None, "reason": reason, "source_ids": sources or [],
            "target": target, "n_inputs": 0}



def _dominant_class(component_materials: list[dict], mats: dict) -> str:
    """Contribution-weighted provenance class of a component (ADR-0007): the class carrying most of its kg CO2e."""
    weight: dict[str, float] = {}
    for m in component_materials:
        f = mats.get(m["material"], {}).get("factor")
        if f is None or not m.get("kg_co2e"):
            continue
        cls = f.provenance_class or "GLOBAL_PROXY"
        weight[cls] = weight.get(cls, 0.0) + float(m["kg_co2e"])
    return max(weight, key=lambda k: weight[k]) if weight else "GLOBAL_PROXY"

def build_vehicle_network(v: Vehicle, grid: str, lifetime_km: float, extra: str = "") -> dict[str, Any]:
    res = vehicle_result(v, grid, lifetime_km, detail=True, extra=extra)
    mats = materials()
    nodes: list[dict] = []
    add = nodes.append
    add(_node("GATE", "gate", f"{v.name}: lifetime total", None, None, status="HUB", region_label=f"{indian_grouping(lifetime_km)} km", stage="LIFETIME"))
    add(_node("HUB:production", "hub", "Vehicle production", 0.0, "GATE", status="HUB", stage="PRODUCTION"))
    add(_node("HUB:use", "hub", "Use phase", 0.0, "GATE", status="HUB", stage="USE", region_label=f"{indian_grouping(lifetime_km)} km"))
    add(_node("HUB:maintenance", "hub", "Maintenance", 0.0, "GATE", status="HUB", stage="MAINTENANCE"))
    groups_present = {c["group"] for c in res["components"] if c["group"] in GROUP_HUBS}
    for g, label in GROUP_HUBS.items():
        if g in groups_present:
            add(_node(f"HUB:{g}", "hub", label, 0.0, "HUB:production", status="HUB", stage="PRODUCTION"))
    for c in res["components"]:
        cid = c["component"]
        target = f"HUB:{c['group']}" if c["group"] in GROUP_HUBS else "HUB:production"
        if cid == "traction_battery":
            chem = v.chemistry or "battery"
            size = f"{v.battery_kwh.value:g} kWh" if v.battery_kwh else ""
            region = ("CN", "China cells, Indian pack") if v.powertrain == "BEV" else ("GLO", "Global supply")
            pack = pack_factors().get(v.chemistry or "", {})
            gp = pack.get("provenance_shares", {}).get("GLOBAL_PROXY")
            reason = (f"{size} {chem} pack: HaritVahan's own pack result per kWh, applied to this car"
                      + (f" ({gp:.1%} of it rests on global-proxy data)." if gp is not None else ".") if v.powertrain == "BEV"
                      else f"{size} {chem} hybrid pack: screening estimate.")
            add(_node(f"C:{cid}", "component", f"Traction battery ({size} {chem})".replace("( ", "("), c["kg_co2e"], target,
                      title="Traction battery", subtitle=None, provenance=pack.get("provenance_class", "GLOBAL_PROXY") if v.powertrain == "BEV" else "GLOBAL_PROXY",
                      data_status="SOURCED" if v.powertrain == "BEV" else "ASSUMPTION", region=region[0], region_label=region[1], reason=reason,
                      sources=["SRC-HV-VEHICLE-ASSUMPTIONS"], stage="PRODUCTION"))
            continue
        top = sorted(c.get("materials", []), key=lambda m: -(m["kg_co2e"] or 0))[:3]
        reason = f"{c['mass_kg']:.0f} kg; mostly " + ", ".join(f"{m['label'].lower()} {m['mass_kg']:.0f} kg" for m in top if m["mass_kg"] > 0.05)
        prov = _dominant_class(c.get("materials", []), mats)
        add(_node(f"C:{cid}", "component" if cid != "fluids" else "material", c["label"], c["kg_co2e"], target, provenance=prov,
                  data_status="ASSUMPTION", reason=reason, region="IN", region_label="India (generic template)",
                  sources=sorted({s for m in top for s in (mats[m["material"]]["factor"].source_ids if mats[m["material"]]["factor"] else [])}),
                  stage="PRODUCTION"))
    asm = assembly_per_vehicle()
    add(_node("E:assembly", "energy", "Vehicle assembly plant", res["lifetime_kg"]["assembly"], "HUB:production", title="Assembly plant",
              provenance="INDIAN_PRIMARY" if v.brand == "Maruti Suzuki" else "INDIAN_ADAPTED", data_status="SOURCED",
              reason=asm.note, sources=list(asm.source_ids), stage="PRODUCTION"))
    km_scale = lifetime_km / 1000.0  # g/km -> kg over the lifetime
    gd = res.get("use_detail", {})
    for key, g_per_km in gd["parts_g_per_km"].items():
        label, why = USE_LABELS[key]
        prov = "GLOBAL_PROXY" if key in ("tailpipe_co2", "tailpipe_non_co2", "solar_pv", "ethanol_supply") else "INDIAN_ADAPTED"
        add(_node(f"U:{key}", "energy", label, g_per_km * km_scale, "HUB:use", title=label, reason=why, provenance=prov,
                  data_status="SOURCED", sources=_use_sources(v, key), stage="USE",
                  region_label="India grid" if key in ("plant_co2", "plant_non_co2", "fuel_chain", "grid_losses") else "India"))
    for key, kg in res["maintenance_kg"].items():
        add(_node(f"M:{key}", "material", MAINT_LABELS[key], kg, "HUB:maintenance", provenance="GLOBAL_PROXY", data_status="ASSUMPTION",
                  reason=_maint_reason(key), sources=["SRC-HV-VEHICLE-ASSUMPTIONS"], stage="MAINTENANCE"))
    # throughputs: in-tree, leaves first
    by_id = {n["id"]: n for n in nodes}
    kids: dict[str, list[str]] = {}
    for n in nodes:
        if n["target"]:
            kids.setdefault(n["target"], []).append(n["id"])

    def tp(nid: str) -> float:
        n = by_id[nid]
        n["throughput"] = (n["value"] or 0.0) + sum(tp(k) for k in kids.get(nid, []))
        n["n_inputs"] = len(kids.get(nid, []))
        return n["throughput"]

    total = tp("GATE")
    for n in nodes:
        n["share"] = n["throughput"] / total if total else None
    edges = [{"source": n["id"], "target": n["target"], "value": n["throughput"],
              "kind": "energy" if n["kind"] == "energy" else "product" if n["kind"] == "hub" else "material", "ghost": False}
             for n in nodes if n["target"]]
    expected = res["lifetime_kg"]["total"]
    return {"nodes": nodes, "edges": edges, "inactive": [], "total": expected, "gate_throughput": total,
            "reconciles": abs(total - expected) <= 1e-9 * max(1.0, abs(expected)), "gate_label": "Lifetime total",
            "network_kind": "Component network", "display_unit": "t",
            "product_system_type": "VEHICLE", "cell_origin": None,
            "method_note": ("Each component adds its production emissions; the use phase and maintenance join at the lifetime total. "
                            "Link width is the CO2e carried, so the gate equals the car's lifetime emissions."),
            "subject": {"id": v.id, "name": v.name, "powertrain": v.powertrain, "powertrain_label": POWERTRAIN_LABEL[v.powertrain]}}


def _use_sources(v: Vehicle, key: str) -> list[str]:
    if key in ("plant_co2", "plant_non_co2", "fuel_chain", "grid_losses"):
        return grid_today()["source_ids"]
    if key == "charging_losses":
        return ["SRC-HV-VEHICLE-ASSUMPTIONS"]
    if key == "solar_pv":
        return ["SRC-IPCC-AR5-WG3-AIII"]
    if key in ("tailpipe_co2", "tailpipe_non_co2"):
        return ["SRC-IPCC-2006-V2-CH3", *v.rw.source_ids]
    if key == "ethanol_supply":
        return ["SRC-PIB-EBP-2026", "SRC-HV-VEHICLE-ASSUMPTIONS"]
    return ["SRC-RSC-JEC-UPSTREAM", "SRC-SBTI-OG-ANNEXD", "SRC-HV-VEHICLE-ASSUMPTIONS"]


def _maint_reason(key: str) -> str:
    P = central_parameters()
    if key == "tyres":
        return f"A set of four every {indian_grouping(P['tyre_life'])} km after the first set."
    if key == "battery_12v":
        return f"One 12 V battery every {P['b12_life']:g} years at {indian_grouping(P['annual_km'])} km a year."
    return f"Engine oil every {indian_grouping(P['oil_change'])} km (none for EVs) plus coolant and brake fluid."
