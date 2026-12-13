"""Comparability rules (P0.2, P0.8, P0.10; agents.md §7.2).

Two results may be compared only when product-system type, functional unit, boundary and impact method
are aligned. Chemistry comparisons additionally warn when inventory resolution or sources differ.
"""
from __future__ import annotations

from typing import Any


def comparability(a: dict[str, Any], b: dict[str, Any]) -> dict[str, Any]:
    """a and b are deterministic result payloads (engine output)."""
    blocking: list[str] = []
    warnings: list[str] = []
    pa, pb = a["product_system"], b["product_system"]
    if pa["type"] != pb["type"]:
        blocking.append(
            f"Product-system types differ ({pa['type']} vs {pb['type']}). A battery pack (per kWh) and an electric powertrain "
            "(per representative powertrain) have different functional units and boundaries and cannot be compared.")
    fa, fb = a["functional_unit"], b["functional_unit"]
    if (fa["unit"], fa["basis"], fa["quantity"]) != (fb["unit"], fb["basis"], fb["quantity"]):
        blocking.append(f"Functional units differ ('{fa['description']}' vs '{fb['description']}').")
    ba, bb = a["boundary"], b["boundary"]
    if (ba["type"], sorted(ba["included_stages"])) != (bb["type"], sorted(bb["included_stages"])):
        blocking.append("System boundaries differ (included stages or boundary type).")
    if a["method"]["id"] != b["method"]["id"]:
        blocking.append(f"Impact methods differ ({a['method']['id']} vs {b['method']['id']}).")
    sa, sb = a["scenario"]["settings"], b["scenario"]["settings"]
    if sa.get("scope_level_filter") != sb.get("scope_level_filter"):
        blocking.append("One result is filtered to a sub-scope (e.g. cell level) — not comparable with a full pack result.")
    if pa["type"] == pb["type"] and pa.get("chemistry") and pb.get("chemistry") and pa.get("chemistry") != pb.get("chemistry"):
        warnings.append(f"Chemistry differs ({pa.get('chemistry')} vs {pb.get('chemistry')}): inventories come from different sources "
                        "(LFP: EES 2025 cell BOM; NMC811: BatPaC/GREET shares) and aluminium resolution differs.")
    if pa.get("synthetic") or pb.get("synthetic"):
        warnings.append("At least one result rests on SYNTHETIC data — illustrative only.")
    if bool(a.get("eol_extension")) != bool(b.get("eol_extension")):
        warnings.append("EOL extension enabled on only one side — compare the core totals only (the extension is reported separately).")
    ua, ub = {u["exchange_id"] for u in a.get("unresolved", [])}, {u["exchange_id"] for u in b.get("unresolved", [])}
    if ua != ub:
        warnings.append("Unresolved (excluded) exchanges differ between the two results; part of the delta may reflect data gaps.")
    return {"comparable": not blocking, "blocking": blocking, "warnings": warnings}
