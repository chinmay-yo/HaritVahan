"""Deterministic, citation-grounded evidence narrative (P1 'citation-grounded summarisation').

No language model is used: every sentence is assembled from engine output and carries the source IDs it
rests on. The narrative can describe and retrieve — it cannot invent factors or perform authoritative
arithmetic (the engine remains the calculator of record).
"""
from __future__ import annotations

from typing import Any

from .. import reference


def _fmt(x: float | None, nd: int = 1) -> str:
    return "—" if x is None else f"{x:,.{nd}f}"


def build_narrative(result: dict[str, Any], mc: dict[str, Any] | None = None, validation: dict[str, Any] | None = None) -> dict[str, Any]:
    src = reference.sources()
    paras: list[dict] = []
    fu = result["functional_unit"]["description"]
    tot = result["total"]["value"]
    sc = result["scenario"]["name"]
    synth = result["product_system"].get("synthetic")
    head = (f"For {fu}, the core cradle-to-gate GWP100 of the {result['product_system']['name']} is {_fmt(tot)} kgCO2e "
            f"under the scenario “{sc}” (engine {result['engine']['version']}, {result['method']['id']}).")
    if synth:
        head = "SYNTHETIC — illustrative only, not a result. " + head
    paras.append({"topic": "headline", "text": head, "citations": []})

    top = result["contributions"]["by_exchange"][:3]
    parts = []
    cites: list[str] = []
    for r in top:
        parts.append(f"{r['flow_name']} ({_fmt(r['value'])} kgCO2e, {r['value'] / tot:.0%})")
        cites += r["source_ids"]
    paras.append({"topic": "hotspots", "text": "The largest contributions are " + "; ".join(parts) + ".", "citations": sorted(set(cites))})

    prov = {p["key"]: p["share"] for p in result["contributions"]["by_provenance"]}
    paras.append({"topic": "provenance",
                  "text": (f"By provenance, {prov.get('INDIAN_PRIMARY', 0):.1%} of the positive result rests on Indian Primary data, "
                           f"{prov.get('INDIAN_ADAPTED', 0):.1%} on Indian Adapted data and {prov.get('GLOBAL_PROXY', 0):.1%} on Global Proxies. "
                           "This is a blended framework, not a wholly Indian-primary database." if result.get("blended_framework") else ""),
                  "citations": []})
    origin = {p["key"]: p["share"] for p in result["contributions"].get("by_factor_origin", [])}
    if origin:
        paras.append({"topic": "factor_origin",
                      "text": (f"Counting the emission factors alone (ADR-0016), {origin.get('INDIAN_PRIMARY', 0):.1%} of the positive result is computed "
                               f"with factors from Indian primary sources and {origin.get('INDIAN_ADAPTED', 0):.1%} with India-adapted factors; "
                               f"{origin.get('GLOBAL_PROXY', 0):.1%} uses global datasets. Quantities may still come from global designs."),
                      "citations": []})

    for loc, info in result.get("electricity", {}).items():
        if info.get("edition_label"):
            txt = (f"Indian electricity uses {info['edition_label']} ({info['original_value']} {info['original_unit']}), converted to delivered "
                   f"electricity with T&D loss {info['td_loss_fraction']:.1%}; CH4/N2O {info['non_co2']}; upstream {info['upstream']}.")
            paras.append({"topic": f"electricity_{loc}", "text": txt, "citations": info.get("source_ids", [])})
        elif loc == "CN" and info.get("resolved_location") == "CN":
            paras.append({"topic": "electricity_CN", "text": f"Imported-cell manufacturing uses the China national average grid factor "
                          f"({info['original_value']} kgCO2/kWh, MEE/NBS 2022) {info['basis']}.", "citations": info.get("source_ids", [])})
    if mc:
        s = mc["statistics"]
        drivers = ", ".join(f"{d['label']} (ρ={d['spearman_rho']:+.2f})" for d in mc["sensitivity"][:3])
        paras.append({"topic": "uncertainty",
                      "text": (f"Within this scenario, Monte Carlo analysis ({mc['settings']['runs']:,} runs, seed {mc['settings']['seed']}) gives a "
                               f"median of {_fmt(s['median'])} and a 5th–95th percentile range of {_fmt(s['p5'])}–{_fmt(s['p95'])} kgCO2e. "
                               f"The main variance drivers are {drivers}. This interval is input-data uncertainty, not the spread between scenarios."),
                      "citations": sorted({sid for d in mc["sensitivity"][:3] for sid in d["source_ids"]})})
    gaps = []
    if result["unresolved"]:
        gaps.append(f"{len(result['unresolved'])} unresolved exchange(s) ({', '.join(u['flow_name'] for u in result['unresolved'])}) "
                    "are excluded from the total and flagged — never treated as zero")
    if result["excluded"]:
        gaps.append(f"{len(result['excluded'])} logged exclusion(s) (cut-off or design choices)")
    if gaps:
        paras.append({"topic": "gaps", "text": "Data gaps: " + "; ".join(gaps) + ".", "citations": []})
    if validation:
        warn = [c for c in validation["checks"] if c["status"] in ("WARN", "FAIL")]
        if warn:
            paras.append({"topic": "validation", "text": "Validation: " + "; ".join(f"{c['check_id']} {c['status']} — {c['summary']}" for c in warn[:5]) + ".",
                          "citations": []})
    if result.get("eol_extension"):
        e = result["eol_extension"]
        paras.append({"topic": "eol", "text": f"The separately reported EOL extension ({e['recovery_option']['label']}) nets {_fmt(e['net'])} kgCO2e "
                      f"(process {_fmt(e['process_emissions']['value'])}, credits {_fmt(e['credits_total'])}); it is not added to the core total.",
                      "citations": sorted({s for c in e["credits"] for s in c["source_ids"]} | set(e["process_emissions"]["source_ids"]))})
    bib = sorted({c for p in paras for c in p["citations"]})
    return {"generator": "deterministic-template (no LLM)", "paragraphs": [p for p in paras if p["text"]],
            "bibliography": [{"source_id": b, "title": src[b].title if b in src else b, "publisher": src[b].publisher if b in src else None,
                              "url": src[b].url if b in src else None} for b in bib]}
