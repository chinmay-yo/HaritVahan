"""Supply-chain network view of a resolved inventory (ADR-0013).

Every included exchange becomes a node that adds its own characterised contribution. Process hubs (cell plant, pack plant,
powertrain assembly and its sub-assemblies) collect what flows into them, freight legs sit between hubs in shipping order,
and everything ends at the factory gate. Each node has exactly one downstream node, so the network is an in-tree rooted at
the gate: the embodied CO2e carried by a link equals the throughput of its source node, and the gate's throughput
reconciles to the core cradle-to-gate total.

Excluded and unresolved exchanges appear as ghost nodes with no value (never zero); inactive exchanges are listed apart.
This module calculates nothing new: values come from the deterministic result it is given.
"""
from __future__ import annotations

import math
import re
from typing import Any

REGION_LABELS = {
    "CN": "China", "IN": "India", "IN-TN": "India (Tamil Nadu)", "INTL": "At sea", "GLO": "Global supply",
    "RER": "Europe", "DE": "Germany", "KR": "South Korea", "JP": "Japan", "US": "United States",
}
HUB_LABELS = {
    "cell": "Cell manufacturing", "pack": "Pack assembly", "assembly": "Powertrain assembly",
    "motor": "Motor", "controller": "Controller", "charger": "Charger", "dcdc": "DC-DC converter",
}
MODE_RANK = {"sea": 0, "rail": 1, "road": 2, "air": 3}
CELL_GROUPS = {"cell", "cell_manufacturing"}
PACK_GROUPS = {"pack", "pack_assembly"}
ENERGY_GROUPS = {"cell_manufacturing": "cell", "pack_assembly": "pack", "powertrain_assembly": "assembly"}


def _region_label(code: str | None) -> str:
    if not code:
        return "Unspecified"
    return REGION_LABELS.get(code, REGION_LABELS.get(code.split("-")[0], code))


def freight_mode(material_key: str | None, flow_name: str) -> str:
    key = (material_key or "").lower()
    for mode in MODE_RANK:
        if key.startswith(mode):
            return mode
    name = flow_name.lower()
    for mode in MODE_RANK:
        if name.startswith(mode):
            return mode
    return "road"


def freight_cargo(flow_name: str) -> str:
    """What a freight leg carries, from its curated name (cells, cell materials, pack or powertrain components)."""
    n = flow_name.lower()
    if "indian-made" in n:
        return "local_cell_materials"   # Made-in-India pathway: Indian suppliers → Indian cell plant (ADR-0016)
    if "cell materials" in n:
        return "cell_materials"
    if "pack components" in n:
        return "pack_components"
    if "components" in n:
        return "components"
    if re.search(r"\bcells\b", n):
        return "cells"
    return "other"


def freight_route(flow_name: str) -> str | None:
    """The route part of a curated freight name ("China → Chennai"), if it has one."""
    tail = flow_name.split("—", 1)[-1]
    if "→" not in tail:
        return None
    return tail.split(",", 1)[-1].strip() if "," in tail else tail.strip()


def build_supply_chain(inv: Any, result: dict) -> dict:
    """Build the network for one resolved inventory and its deterministic result.

    `inv` is a ResolvedInventory (product system, settings, resolved exchanges); `result` is the calculation output for it.
    """
    ps = inv.product_system
    is_pack = ps.type.value == "BATTERY_PACK"
    contrib = {r["exchange_id"]: r for r in result["contributions"]["by_exchange"]}
    total = result["total"]["value"]
    factory = ps.factory_location or "IN"

    nodes: dict[str, dict] = {}
    parent: dict[str, str] = {}
    edge_kind: dict[str, str] = {}
    inactive: list[dict] = []

    def add(node: dict) -> str:
        nodes[node["id"]] = node
        return node["id"]

    def hub(key: str, region: str) -> str:
        hid = f"HUB:{key}"
        if hid not in nodes:
            add({"id": hid, "kind": "hub", "label": HUB_LABELS.get(key, key.replace("_", " ").capitalize()), "exchange_id": None,
                 "stage": None, "status": "HUB", "value": 0.0, "provenance_class": None, "data_status": None,
                 "region": region, "region_label": _region_label(region), "mode": None, "route": None, "reason": None,
                 "source_ids": []})
        return hid

    gate = add({"id": "GATE", "kind": "gate", "label": "Factory gate", "exchange_id": None, "stage": None, "status": "HUB",
                "value": 0.0, "provenance_class": None, "data_status": None, "region": factory, "region_label": _region_label(factory),
                "mode": None, "route": None, "reason": ps.boundary.gate_description, "source_ids": []})

    # Region of the cell plant follows the electricity that actually powers it in this scenario.
    cell_region = None
    for re_ in inv.exchanges:
        e = re_.exchange
        if re_.status == "INCLUDED" and e.component_group == "cell_manufacturing" and e.flow_category.value == "ELECTRICITY":
            cell_region = e.geography
    if cell_region is None:
        origin = getattr(inv.settings, "cell_origin", "IMPORTED_CHINA")
        cell_region = "CN" if origin == "IMPORTED_CHINA" else "IN"

    final_hub = hub("pack" if is_pack else "assembly", factory)
    parent[final_hub] = gate
    edge_kind[final_hub] = "product"
    if is_pack and any(r.exchange.component_group in CELL_GROUPS for r in inv.exchanges):
        hub("cell", cell_region)

    def exchange_node(re_: Any) -> dict:
        e = re_.exchange
        c = contrib.get(e.exchange_id)
        ghost = re_.status != "INCLUDED"
        fc = e.flow_category.value
        kind = {"ELECTRICITY": "energy", "TRANSPORT": "freight", "COMPONENT": "component"}.get(fc, "material")
        return {"id": e.exchange_id, "kind": kind, "label": e.flow_name, "exchange_id": e.exchange_id, "stage": e.stage.value,
                "status": re_.status, "value": None if ghost else (c["value"] if c else 0.0),
                "provenance_class": re_.provenance_class or (e.provenance_class.value if e.provenance_class else None),
                "data_status": e.data_status.value, "region": e.geography, "region_label": _region_label(e.geography),
                "mode": freight_mode(e.material_key, e.flow_name) if kind == "freight" else None,
                "route": freight_route(e.flow_name) if kind == "freight" else None,
                "reason": re_.reason if ghost else None, "source_ids": list(e.source_ids)}

    # Place every exchange: target hub (or freight chain feeding it) by component group; freight legs by cargo.
    chains: dict[str, list[dict]] = {}
    feeds: dict[str, list[tuple[str, str]]] = {}   # cargo -> [(node id, edge kind)] that enter that chain
    for re_ in inv.exchanges:
        e = re_.exchange
        if re_.status == "INACTIVE":
            inactive.append({"exchange_id": e.exchange_id, "label": e.flow_name, "reason": re_.reason})
            continue
        node = exchange_node(re_)
        nid = add(node)
        group = e.component_group or ""
        ghost = node["status"] in ("EXCLUDED", "UNRESOLVED")
        kind = "energy" if node["kind"] == "energy" else ("freight" if node["kind"] == "freight" else "material")
        if node["kind"] == "freight":
            if ghost:
                parent[nid], edge_kind[nid] = final_hub, "freight"
            else:
                chains.setdefault(freight_cargo(e.flow_name), []).append(node)
            continue
        if group in ENERGY_GROUPS:
            target = hub(ENERGY_GROUPS[group], cell_region if group == "cell_manufacturing" else factory)
            parent[nid], edge_kind[nid] = target, kind
        elif is_pack and group in CELL_GROUPS:
            if ghost:
                parent[nid], edge_kind[nid] = hub("cell", cell_region), kind
            else:
                local = (e.geography or "").upper().startswith("IN")
                feeds.setdefault("local_cell_materials" if local else "cell_materials", []).append((nid, kind))
        elif is_pack and group in PACK_GROUPS:
            if ghost:
                parent[nid], edge_kind[nid] = final_hub, kind
            else:
                feeds.setdefault("pack_components", []).append((nid, kind))
        elif not is_pack and group:
            sub = hub(group, e.geography or "GLO")
            parent[nid], edge_kind[nid] = sub, kind
        else:
            parent[nid], edge_kind[nid] = final_hub, kind

    if not is_pack:
        for hid in [h for h in nodes if h.startswith("HUB:") and h not in (final_hub,)]:
            feeds.setdefault("components", []).append((hid, "product"))
    if is_pack and "HUB:cell" in nodes:
        feeds.setdefault("cells", []).append(("HUB:cell", "product"))

    cell_dest = "HUB:cell" if "HUB:cell" in nodes else final_hub
    destinations = {"cell_materials": cell_dest, "local_cell_materials": cell_dest, "cells": final_hub,
                    "pack_components": final_hub, "components": final_hub}

    def link_chain(cargo: str, sources: list[tuple[str, str]], legs: list[dict], dest: str) -> None:
        legs = sorted(legs, key=lambda n: (MODE_RANK.get(n["mode"] or "road", 9), n["id"]))
        entry = legs[0]["id"] if legs else dest
        for nid, kind in sources:
            parent[nid], edge_kind[nid] = entry, kind
        for a, b in zip(legs, legs[1:]):
            parent[a["id"]], edge_kind[a["id"]] = b["id"], "freight"
        if legs:
            parent[legs[-1]["id"]], edge_kind[legs[-1]["id"]] = dest, "freight"

    for cargo, dest in destinations.items():
        link_chain(cargo, feeds.get(cargo, []), chains.pop(cargo, []), dest)
    for legs in chains.values():          # freight whose cargo is not recognised enters the final hub directly
        for leg in legs:
            parent[leg["id"]], edge_kind[leg["id"]] = final_hub, "freight"

    # Throughput: own contribution plus everything flowing in (post-order over the in-tree).
    children: dict[str, list[str]] = {}
    for child, par in parent.items():
        children.setdefault(par, []).append(child)
    memo: dict[str, float] = {}

    def throughput(nid: str) -> float:
        if nid in memo:
            return memo[nid]
        own = nodes[nid]["value"] or 0.0
        memo[nid] = math.fsum([own] + [throughput(c) for c in children.get(nid, [])])
        return memo[nid]

    gate_total = throughput(gate)
    out_nodes = []
    for nid, n in nodes.items():
        t = throughput(nid)
        out_nodes.append({**n, "throughput": t, "share": (t / total) if total else None,
                          "target": parent.get(nid), "n_inputs": len(children.get(nid, []))})
    edges = [{"source": c, "target": p, "value": throughput(c), "kind": edge_kind.get(c, "material"),
              "ghost": nodes[c]["status"] in ("EXCLUDED", "UNRESOLVED")} for c, p in parent.items()]
    return {
        "nodes": out_nodes,
        "edges": edges,
        "inactive": inactive,
        "total": total,
        "gate_throughput": gate_total,
        "reconciles": abs(gate_total - total) <= 1e-9 * max(1.0, abs(total)),
        "cell_origin": getattr(inv.settings, "cell_origin", None) if is_pack else None,
        "product_system_type": ps.type.value,
        "method_note": ("Link width is the embodied CO2e carried along that flow: each node adds its own contribution to what "
                        "it receives, so the factory gate equals the core cradle-to-gate total. Ghost nodes are excluded or "
                        "unresolved exchanges and carry no value; inactive exchanges are not part of this scenario."),
    }
