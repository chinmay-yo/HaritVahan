"""Reproducible export packages (P0.13): JSON, CSV, Excel workbook, HTML report, PDF report and ZIP bundle.

Exported totals and units come from the saved result snapshot (never recomputed differently). The ZIP
includes a dependency-free reproduce.py that rebuilds the headline total from primitive values
(quantities, factor constants, parameters, GWPs) so an evaluator can independently check the arithmetic.
Licensed or non-redistributable sources are exported as metadata only (no raw content is bundled).
"""
from __future__ import annotations

import csv
import datetime as dt
import html
import io
import json
import zipfile
from typing import Any

from .. import ENGINE_VERSION, SCHEMA_VERSION, reference
from ..domain.models import ProductSystem, Scenario
from ..scenarios.resolver import ResolvedInventory
from .narrative import build_narrative

PACKAGE_FORMAT = "haritvahan-result-package"


def _resolved_inventory_rows(inv: ResolvedInventory) -> list[dict]:
    rows = []
    for re_ in inv.exchanges:
        e = re_.exchange
        q = e.quantity
        row = {
            "exchange_id": e.exchange_id, "flow_name": e.flow_name, "process_name": e.process_name, "stage": e.stage.value,
            "scope_level": e.scope_level.value, "component_group": e.component_group, "material_key": e.material_key,
            "flow_category": e.flow_category.value, "status": re_.status, "status_reason": re_.reason,
            "provenance_class": re_.provenance_class, "data_status": e.data_status.value, "geography": e.geography,
            "data_geography": e.data_geography, "reference_year": e.reference_year, "source_ids": e.source_ids,
            "quantity": {"mode": q.mode, "value": re_.quantity_value, "unit": re_.quantity_unit, "original_value": q.original_value,
                         "original_unit": q.original_unit, "conversion_method": q.conversion_method, "conversion_factor": q.conversion_factor,
                         "canonical_value": q.canonical_value, "param": q.param, "multiplier": q.multiplier, "mass_param": q.mass_param,
                         "distance_param": q.distance_param},
            "pedigree": e.pedigree.model_dump() if e.pedigree else None,
            "adaptation": e.adaptation.model_dump() if e.adaptation else None,
            "global_proxy": e.global_proxy.model_dump() if e.global_proxy else None,
            "exclusion": e.exclusion.model_dump(mode="json") if e.exclusion else None,
            "limitations": e.limitations,
            "factor": None,
        }
        if re_.factor:
            row["factor"] = {"factor_id": re_.factor.factor_id, "name": re_.factor.name, "unit": re_.factor.unit,
                             "components": [{"component_id": c.component_id, "label": c.label, "gas": c.gas, "unit": c.unit, "const": c.const,
                                             "mul": c.mul, "div": c.div, "one_minus_div": c.one_minus_div, "weight_param": c.weight_param,
                                             "weight_complement": c.weight_complement, "gwp": c.gwp, "provenance_class": c.provenance_class,
                                             "source_ids": c.source_ids, "characterisation_basis": c.characterisation_basis}
                                            for c in re_.factor.components]}
        rows.append(row)
    return rows


def _limitations(ps: ProductSystem, result: dict) -> list[str]:
    lim = [
        "Blended framework: Global Proxy and Indian Adapted inputs remain; not a verified result for any commercial vehicle (abstract data-integrity statement).",
        "Core boundary is cradle-to-gate; use phase, maintenance and end-of-life are outside the core result (EOL only as a separate extension).",
        "Literature CO2e factors are used as reported; their characterisation bases differ and are flagged, not re-characterised.",
        "CEA factor is a national average; state- or plant-specific factors are used only when defensibly sourced.",
        "Cell production energy (Degen et al. 2023) is modelled entirely as electricity (Kallitsis et al. 2024 convention) — an upper bound on coal-heavy grids.",
    ]
    for u in result.get("unresolved", []):
        lim.append(f"Unresolved: {u['flow_name']} — {u['reason']}")
    for x in result.get("excluded", []):
        lim.append(f"Excluded ({x['type']}): {x['flow_name']} — {x['reason']}")
    lim += [f"Representative-system note: {n}" for n in ps.representative_system_notes]
    return lim


def build_package(*, study_meta: dict, ps: ProductSystem, scenario: Scenario, inv: ResolvedInventory, result: dict,
                  mc: dict | None = None, validation: dict | None = None) -> dict[str, Any]:
    src_ids = set()
    for e in ps.exchanges:
        src_ids.update(e.source_ids)
    for row in result["contributions"]["by_exchange"]:
        src_ids.update(row["source_ids"])
    for p in result["parameters_used"]:
        src_ids.update(p["source_ids"])
    used_factor_ids = sorted({r["factor_id"] for r in result["contributions"]["by_exchange"] if not r["factor_id"].startswith("ELECTRICITY:")})
    lib = reference.factors()
    for fid in used_factor_ids:
        src_ids.update(lib[fid].source_ids)
    reg = reference.sources()
    sources = [reg[s].model_dump(mode="json") for s in sorted(src_ids) if s in reg]
    for s in sources:
        s["raw_content_included"] = False
        s["export_note"] = "Metadata only; raw source content is never bundled (licence-aware export)."
    return {
        "package_format": PACKAGE_FORMAT,
        "package_version": SCHEMA_VERSION,
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "generator": f"HaritVahan LCA workbench (engine {ENGINE_VERSION})",
        "study": study_meta,
        "product_system": ps.model_dump(mode="json"),
        "scenario": scenario.model_dump(mode="json"),
        "parameters": {k: v.value for k, v in inv.params.items()},
        "resolved_inventory": _resolved_inventory_rows(inv),
        "deterministic_result": result,
        "monte_carlo": mc,
        "validation": validation,
        "narrative": build_narrative(result, mc, validation),
        "factors_used": [lib[f].model_dump(mode="json") for f in used_factor_ids],
        "sources": sources,
        "limitations": _limitations(ps, result),
        "synthetic": bool(ps.synthetic or result.get("synthetic_share", 0) > 0),
        "reproduction": {"instructions": "python reproduce.py package.json", "expected_total": result["total"]["value"],
                         "input_hash": result["input_hash"], "tolerance": 1e-9},
    }


REPRODUCE_PY = r'''#!/usr/bin/env python3
"""Independent reconstruction of the HaritVahan headline result (standard library only).

    GHG = Σ_i A_i × Σ_c (const_c × Π mul / Π div / Π(1−x) × weight_c × GWP_c)

Usage: python reproduce.py package.json
"""
import json
import sys

pkg = json.load(open(sys.argv[1] if len(sys.argv) > 1 else "package.json", encoding="utf-8"))
P = pkg["parameters"]
total = 0.0
for e in pkg["resolved_inventory"]:
    if e["status"] != "INCLUDED":
        continue
    q = e["quantity"]
    if q["mode"] == "LITERAL":
        A = q["canonical_value"]
    elif q["mode"] == "PARAM":
        A = P[q["param"]] * q["multiplier"]
    elif q["mode"] == "TRANSPORT":
        A = P[q["mass_param"]] / 1000.0 * P[q["distance_param"]]
    else:
        raise SystemExit(f"cannot rebuild quantity for {e['exchange_id']}")
    for c in e["factor"]["components"]:
        v = c["const"]
        for p in c["mul"]:
            v *= P[p]
        for p in c["div"]:
            v /= P[p]
        for p in c["one_minus_div"]:
            v /= (1.0 - P[p])
        if c["weight_param"]:
            w = P[c["weight_param"]]
            v *= (1.0 - w) if c["weight_complement"] else w
        total += A * v * c["gwp"]
reported = pkg["deterministic_result"]["total"]["value"]
print(f"Reconstructed total: {total:.9f} kgCO2e")
print(f"Reported total:      {reported:.9f} kgCO2e")
print(f"Functional unit:     {pkg['deterministic_result']['total']['per']}")
ok = abs(total - reported) <= max(1e-9, abs(reported) * 1e-12)
print("MATCH" if ok else "MISMATCH")
sys.exit(0 if ok else 1)
'''


def _csv(rows: list[dict], fields: list[str]) -> str:
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=fields, extrasaction="ignore", lineterminator="\n")
    w.writeheader()
    for r in rows:
        w.writerow({k: (json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v) for k, v in r.items()})
    return buf.getvalue()


def export_csv_bundle(pkg: dict) -> dict[str, str]:
    res = pkg["deterministic_result"]
    synthetic_label = "SYNTHETIC" if pkg["synthetic"] else ""
    inv_rows = []
    for r in pkg["resolved_inventory"]:
        q = r["quantity"]
        inv_rows.append({"exchange_id": r["exchange_id"], "flow_name": r["flow_name"], "stage": r["stage"], "scope_level": r["scope_level"],
                         "status": r["status"], "provenance_class": r["provenance_class"], "data_status": r["data_status"],
                         "original_value": q["original_value"], "original_unit": q["original_unit"], "canonical_value": q["value"],
                         "canonical_unit": q["unit"], "conversion_method": q["conversion_method"],
                         "factor_id": (r["factor"] or {}).get("factor_id"), "geography": r["geography"], "reference_year": r["reference_year"],
                         "source_ids": r["source_ids"], "pedigree": r["pedigree"], "limitations": r["limitations"], "synthetic_label": synthetic_label})
    contrib = [{"exchange_id": c["exchange_id"], "flow_name": c["flow_name"], "stage": c["stage"], "provenance_class": c["provenance_class"],
                "quantity": c["quantity"], "unit": c["unit"], "factor_id": c["factor_id"], "ef_kgco2e_per_unit": c["ef_total_kgco2e_per_unit"],
                "value_kgco2e": c["value"], "share": c["value"] / res["total"]["value"] if res["total"]["value"] else 0, "source_ids": c["source_ids"]}
               for c in res["contributions"]["by_exchange"]]
    files = {
        "inventory.csv": _csv(inv_rows, list(inv_rows[0].keys()) if inv_rows else ["exchange_id"]),
        "contributions.csv": _csv(contrib, list(contrib[0].keys()) if contrib else ["exchange_id"]),
        "contributions_by_stage.csv": _csv(res["contributions"]["by_stage"], ["key", "label", "value", "share", "note"]),
        "contributions_by_provenance.csv": _csv(res["contributions"]["by_provenance"], ["key", "label", "value", "share"]),
        "contributions_by_factor_origin.csv": _csv(res["contributions"].get("by_factor_origin", []), ["key", "label", "value", "share"]),
        "parameters.csv": _csv(res["parameters_used"], ["param_id", "label", "value", "unit", "data_status", "origin", "baseline_value", "source_ids"]),
        "exclusions_and_gaps.csv": _csv([{**x, "kind": "EXCLUDED"} for x in res["excluded"]] + [{**u, "kind": "UNRESOLVED"} for u in res["unresolved"]],
                                        ["kind", "exchange_id", "flow_name", "type", "reason", "mass_kg", "mass_share_pct", "evidence_source_ids"]),
        "sources.csv": _csv(pkg["sources"], ["source_id", "title", "publisher", "year", "source_type", "url", "doi", "licence",
                                             "redistribution_allowed", "retrieved_at", "version", "limitations"]),
        "summary.csv": _csv([{"metric": "core_total_kgco2e", "value": res["total"]["value"], "unit": res["total"]["unit"], "per": res["total"]["per"]},
                             {"metric": "cell_level_subtotal", "value": res.get("cell_level_subtotal"), "unit": "kgCO2e", "per": res["total"]["per"]},
                             {"metric": "input_hash", "value": res["input_hash"], "unit": "", "per": ""},
                             {"metric": "engine_version", "value": res["engine"]["version"], "unit": "", "per": ""},
                             {"metric": "method", "value": res["method"]["id"], "unit": "", "per": ""},
                             {"metric": "synthetic", "value": pkg["synthetic"], "unit": "", "per": ""}],
                            ["metric", "value", "unit", "per"]),
    }
    sc = pkg["scenario"]
    sc_rows = [{"field": k, "value": sc.get(k)} for k in ("scenario_id", "name", "kind", "description", "assumption_owner", "confidence", "template_id", "notes")]
    sc_rows += [{"field": f"settings.{k}", "value": v} for k, v in (sc.get("settings") or {}).items()]
    sc_rows += [{"field": f"parameter_override.{k}", "value": v} for k, v in (sc.get("parameter_overrides") or {}).items()]
    sc_rows += [{"field": "source_ids", "value": sc.get("source_ids")}]
    files["scenario.csv"] = _csv(sc_rows, ["field", "value"])
    if pkg.get("monte_carlo"):
        mc = pkg["monte_carlo"]
        files["montecarlo_summary.csv"] = _csv([{"statistic": k, "value": v} for k, v in mc["statistics"].items()] +
                                              [{"statistic": "runs", "value": mc["settings"]["runs"]}, {"statistic": "seed", "value": mc["settings"]["seed"]}],
                                              ["statistic", "value"])
        files["sensitivity.csv"] = _csv(mc["sensitivity"], ["input_id", "input_type", "label", "distribution", "base_value", "spearman_rho",
                                                            "rho_squared_share", "exchange_id", "factor_id", "param_id", "source_ids"])
    if pkg.get("validation"):
        files["validation.csv"] = _csv(pkg["validation"]["checks"], ["check_id", "status", "summary", "affected"])
    return files


def export_xlsx(pkg: dict) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill

    wb = Workbook()
    ws = wb.active
    ws.title = "README"
    res = pkg["deterministic_result"]
    hdr = Font(bold=True, color="FFFFFF")
    fill = PatternFill("solid", fgColor="1F4E46")
    rows = [
        ["HaritVahan result package", ""],
        ["Study", pkg["study"].get("title")],
        ["Product system", res["product_system"]["name"]],
        ["Functional unit", res["total"]["per"]],
        ["Scenario", res["scenario"]["name"]],
        ["Core cradle-to-gate GWP100 (kgCO2e)", res["total"]["value"]],
        ["Cell-level subtotal (kgCO2e)", res.get("cell_level_subtotal")],
        ["Method", res["method"]["label"]],
        ["Engine", f"{res['engine']['name']} {res['engine']['version']}"],
        ["Input hash", res["input_hash"]],
        ["Synthetic data", "YES — illustrative only" if pkg["synthetic"] else "No"],
        ["Generated", pkg["generated_at"]],
        ["Note", "Exported values equal the saved result snapshot. EOL extension (if any) is reported separately and not included above."],
    ]
    for r in rows:
        ws.append(r)
    ws["A1"].font = Font(bold=True, size=14)
    ws.column_dimensions["A"].width = 40
    ws.column_dimensions["B"].width = 100
    for name, content in export_csv_bundle(pkg).items():
        sh = wb.create_sheet(name.replace(".csv", "")[:31])
        reader = csv.reader(io.StringIO(content))
        for i, row in enumerate(reader):
            vals = []
            for v in row:
                try:
                    vals.append(float(v) if v not in ("", "True", "False") and not v.startswith("{") and not v.startswith("[") else v)
                except ValueError:
                    vals.append(v)
            sh.append(vals)
            if i == 0:
                for c in sh[1]:
                    c.font = hdr
                    c.fill = fill
                    c.alignment = Alignment(wrap_text=True)
        sh.freeze_panes = "A2"
        for col in sh.columns:
            sh.column_dimensions[col[0].column_letter].width = 22
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


# ---------------------------------------------------------------------------- HTML report
PROV_COLORS = {"INDIAN_PRIMARY": "#0f766e", "INDIAN_ADAPTED": "#b45309", "GLOBAL_PROXY": "#475569"}


def _svg_hbar(rows: list[tuple[str, float]], width: int = 640, unit: str = "kgCO2e") -> str:
    if not rows:
        return ""
    mx = max(v for _, v in rows) or 1.0
    bh, gap, lw = 18, 6, 230
    h = len(rows) * (bh + gap) + 10
    out = [f'<svg viewBox="0 0 {width} {h}" width="100%" role="img" xmlns="http://www.w3.org/2000/svg">']
    for i, (label, v) in enumerate(rows):
        y = 5 + i * (bh + gap)
        w = max(0.0, (width - lw - 90) * v / mx)
        out.append(f'<text x="{lw - 6}" y="{y + 13}" text-anchor="end" font-size="11" fill="#1f2937">{html.escape(label[:38])}</text>')
        out.append(f'<rect x="{lw}" y="{y}" width="{w:.1f}" height="{bh}" fill="#1f4e46" rx="2"/>')
        out.append(f'<text x="{lw + w + 5:.1f}" y="{y + 13}" font-size="11" fill="#111827">{v:,.2f}</text>')
    out.append("</svg>")
    return "".join(out)


def _svg_prov(prov: list[dict], width: int = 640) -> str:
    x = 0.0
    out = [f'<svg viewBox="0 0 {width} 46" width="100%" role="img" xmlns="http://www.w3.org/2000/svg">',
           '<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">'
           '<line x1="0" y1="0" x2="0" y2="6" stroke="#fff" stroke-width="2"/></pattern>'
           '<pattern id="dots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.2" fill="#fff"/></pattern></defs>']
    pat = {"INDIAN_ADAPTED": "url(#hatch)", "GLOBAL_PROXY": "url(#dots)"}
    for p in prov:
        w = width * p["share"]
        if w <= 0:
            continue
        out.append(f'<rect x="{x:.1f}" y="0" width="{w:.1f}" height="24" fill="{PROV_COLORS[p["key"]]}"/>')
        if p["key"] in pat:
            out.append(f'<rect x="{x:.1f}" y="0" width="{w:.1f}" height="24" fill="{pat[p["key"]]}" opacity="0.45"/>')
        x += w
    lx = 0
    for p in prov:
        out.append(f'<rect x="{lx}" y="30" width="10" height="10" fill="{PROV_COLORS[p["key"]]}"/>'
                   f'<text x="{lx + 14}" y="39" font-size="11">{p["label"]} {p["share"]:.1%}</text>')
        lx += 210
    out.append("</svg>")
    return "".join(out)


def _svg_hist(mc: dict, width: int = 640, height: int = 160) -> str:
    edges, counts = mc["histogram"]["bin_edges"], mc["histogram"]["counts"]
    mx = max(counts) or 1
    lo, hi = edges[0], edges[-1]
    sx = lambda v: 40 + (width - 60) * (v - lo) / ((hi - lo) or 1)  # noqa: E731
    out = [f'<svg viewBox="0 0 {width} {height + 30}" width="100%" role="img" xmlns="http://www.w3.org/2000/svg">']
    for i, c in enumerate(counts):
        x0, x1 = sx(edges[i]), sx(edges[i + 1])
        h = height * c / mx
        out.append(f'<rect x="{x0:.1f}" y="{height - h:.1f}" width="{max(0.5, x1 - x0 - 1):.1f}" height="{h:.1f}" fill="#94a3b8"/>')
    s = mc["statistics"]
    for key, label, dash in (("p5", "P5", "4 3"), ("median", "Median", ""), ("p95", "P95", "4 3")):
        x = sx(s[key])
        out.append(f'<line x1="{x:.1f}" x2="{x:.1f}" y1="0" y2="{height}" stroke="#0f172a" stroke-width="1.5" stroke-dasharray="{dash}"/>'
                   f'<text x="{x + 3:.1f}" y="12" font-size="10">{label} {s[key]:.1f}</text>')
    out.append(f'<text x="40" y="{height + 22}" font-size="10">{lo:.1f}</text><text x="{width - 20}" y="{height + 22}" font-size="10" text-anchor="end">{hi:.1f} kgCO2e</text>')
    out.append("</svg>")
    return "".join(out)


def export_html(pkg: dict) -> str:
    from jinja2 import Environment, BaseLoader, select_autoescape

    res = pkg["deterministic_result"]
    env = Environment(loader=BaseLoader(), autoescape=select_autoescape(["html"]))
    tpl = env.from_string(REPORT_TEMPLATE)
    top = [(r["flow_name"], r["value"]) for r in res["contributions"]["by_exchange"][:10]]
    stages = [(s["label"], s["value"]) for s in res["contributions"]["by_stage"]]
    return tpl.render(pkg=pkg, res=res, mc=pkg.get("monte_carlo"), val=pkg.get("validation"), nar=pkg["narrative"],
                      svg_top=_svg_hbar(top), svg_stage=_svg_hbar(stages), svg_prov=_svg_prov(res["contributions"]["by_provenance"]),
                      svg_hist=_svg_hist(pkg["monte_carlo"]) if pkg.get("monte_carlo") else "")


REPORT_TEMPLATE = """<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>HaritVahan report — {{ pkg.study.title }}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;max-width:980px;margin:24px auto;padding:0 20px;line-height:1.45}
h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;border-bottom:2px solid #1f4e46;padding-bottom:4px;margin-top:28px}
table{border-collapse:collapse;width:100%;font-size:12px;margin:8px 0}th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:left;vertical-align:top}
th{background:#e2e8f0}td.num{text-align:right;font-variant-numeric:tabular-nums}.kpi{display:flex;gap:16px;flex-wrap:wrap}
.kpi div{border:1px solid #cbd5e1;border-radius:6px;padding:10px 14px;min-width:180px}.kpi b{display:block;font-size:22px}
.badge{display:inline-block;padding:1px 6px;border-radius:4px;font-size:11px;font-weight:600;border:1px solid}
.IP{color:#0f766e;border-color:#0f766e}.IA{color:#b45309;border-color:#b45309}.GP{color:#475569;border-color:#475569}
.warn{background:#fff7ed;border-left:4px solid #c2410c;padding:8px 12px}.syn{background:#fdf2f8;border:2px dashed #be185d;padding:10px;font-weight:700;color:#9d174d}
.PASS{color:#166534}.WARN{color:#9a3412}.FAIL{color:#991b1b}.INFO{color:#334155}small{color:#475569}
@media print{body{margin:0}h2{page-break-after:avoid}}
</style></head><body>
<h1>{{ res.product_system.name }}</h1>
<div><small>Study: {{ pkg.study.title }} · version {{ pkg.study.version_no }} · scenario “{{ res.scenario.name }}” · generated {{ pkg.generated_at }}</small></div>
{% if pkg.synthetic %}<p class="syn">SYNTHETIC — schema demonstration only. These numbers are not a result and must never be presented as observed data.</p>{% endif %}
<div class="kpi">
<div>Core cradle-to-gate GWP100<b>{{ '%.2f'|format(res.total.value) }} kgCO2e</b><small>per {{ res.total.per }}</small></div>
{% if res.cell_level_subtotal is not none %}<div>Cell-level subtotal<b>{{ '%.2f'|format(res.cell_level_subtotal) }}</b><small>kgCO2e per kWh cell</small></div>{% endif %}
{% if mc %}<div>Monte Carlo median (P5–P95)<b>{{ '%.1f'|format(mc.statistics.median) }}</b><small>{{ '%.1f'|format(mc.statistics.p5) }}–{{ '%.1f'|format(mc.statistics.p95) }} · {{ mc.settings.runs }} runs · seed {{ mc.settings.seed }}</small></div>{% endif %}
{% if val %}<div>Validation<b class="{{ val.overall }}">{{ val.overall }}</b><small>{{ val.counts.PASS }} pass · {{ val.counts.WARN }} warn · {{ val.counts.FAIL }} fail</small></div>{% endif %}
</div>
<h2>Evidence narrative</h2>
{% for p in nar.paragraphs %}<p>{{ p.text }}{% if p.citations %} <small>[{{ p.citations|join(', ') }}]</small>{% endif %}</p>{% endfor %}
<h2>Scope and boundary</h2>
<table><tr><th>Functional unit</th><td>{{ res.functional_unit.description }}</td></tr>
<tr><th>Boundary</th><td>{{ res.boundary.type }} — included: {{ res.boundary.included_stages|join(', ') }}; outside core: {{ res.boundary.excluded_stages|join(', ') }}</td></tr>
<tr><th>Gate</th><td>{{ res.boundary.gate_description }}</td></tr>
<tr><th>Method</th><td>{{ res.method.label }}</td></tr>
<tr><th>Engine / input hash</th><td>{{ res.engine.name }} {{ res.engine.version }} · {{ res.input_hash }}</td></tr></table>
<h2>Provenance share of the result</h2>{{ svg_prov|safe }}<p><small>{{ res.provenance_share_method }}</small></p>
<h2>Contribution by life-cycle stage</h2>{{ svg_stage|safe }}
<h2>Top contributing exchanges</h2>{{ svg_top|safe }}
<table><tr><th>ID</th><th>Exchange</th><th>Class</th><th>Quantity</th><th>EF (kgCO2e/unit)</th><th>kgCO2e</th><th>Share</th><th>Sources</th></tr>
{% for r in res.contributions.by_exchange %}<tr><td>{{ r.exchange_id }}</td><td>{{ r.flow_name }}</td><td>{{ r.provenance_class }}</td>
<td class="num">{{ '%.4g'|format(r.quantity) }} {{ r.unit }}</td><td class="num">{{ '%.4g'|format(r.ef_total_kgco2e_per_unit) }}</td>
<td class="num">{{ '%.3f'|format(r.value) }}</td><td class="num">{{ '%.1f'|format(100*r.value/res.total.value) }}%</td><td>{{ r.source_ids|join(', ') }}</td></tr>{% endfor %}</table>
{% if res.electricity %}<h2>Electricity accounting</h2><table>{% for loc, e in res.electricity.items() %}<tr><th>{{ loc }}</th><td>{{ e.label }}<br><small>
{% if e.edition_label %}{{ e.original_value }} {{ e.original_unit }} → {{ e.converted_value }} {{ e.converted_unit }}; T&D loss {{ '%.1f'|format(100*e.td_loss_fraction) }}%; CH4/N2O {{ e.non_co2 }}; upstream {{ e.upstream }}{% else %}{{ e.basis }}{% endif %}</small></td></tr>{% endfor %}</table>{% endif %}
{% if mc %}<h2>Uncertainty within this scenario (Monte Carlo)</h2>{{ svg_hist|safe }}
<p><small>{{ mc.label }}. Sampler {{ mc.settings.sampler }}, numpy {{ mc.settings.numpy_version }}.</small></p>
<table><tr><th>Driver</th><th>Type</th><th>Spearman ρ</th><th>Share of variance (ρ²)</th></tr>{% for s in mc.sensitivity[:10] %}
<tr><td>{{ s.label }}</td><td>{{ s.input_type }}</td><td class="num">{{ '%+.3f'|format(s.spearman_rho) }}</td><td class="num">{{ '%.1f'|format(100*s.rho_squared_share) }}%</td></tr>{% endfor %}</table>{% endif %}
{% if res.eol_extension %}<h2>End-of-life extension (separate — not in the core total)</h2>
<p>{{ res.eol_extension.convention }} Recovery: {{ res.eol_extension.recovery_option.label }}. Process {{ '%.2f'|format(res.eol_extension.process_emissions.value) }} kgCO2e;
credits {{ '%.2f'|format(res.eol_extension.credits_total) }}; net {{ '%.2f'|format(res.eol_extension.net) }} kgCO2e.</p>{% endif %}
{% if val %}<h2>Validation</h2><table><tr><th>Check</th><th>Status</th><th>Summary</th></tr>{% for c in val.checks %}
<tr><td>{{ c.check_id }}</td><td class="{{ c.status }}">{{ c.status }}</td><td>{{ c.summary }}</td></tr>{% endfor %}</table>{% endif %}
<h2>Exclusions, data gaps and limitations</h2><ul>{% for l in pkg.limitations %}<li>{{ l }}</li>{% endfor %}</ul>
<h2>Sources</h2><table><tr><th>ID</th><th>Source</th><th>Licence</th><th>Retrieved</th></tr>{% for s in pkg.sources %}
<tr><td>{{ s.source_id }}</td><td>{{ s.title }} — {{ s.publisher }}{% if s.doi %} (doi:{{ s.doi }}){% endif %}{% if s.url %}<br><small>{{ s.url }}</small>{% endif %}</td><td>{{ s.licence }}</td><td>{{ s.retrieved_at }}</td></tr>{% endfor %}</table>
<p><small>Reproduce the headline: <code>python reproduce.py package.json</code> (included in the ZIP export).</small></p>
</body></html>"""


def export_pdf(pkg: dict) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    res = pkg["deterministic_result"]
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=14 * mm, bottomMargin=14 * mm,
                            title=f"HaritVahan report — {pkg['study'].get('title')}")
    ss = getSampleStyleSheet()
    body = ss["BodyText"]
    body.fontSize = 9
    body.leading = 12
    story = [Paragraph(html.escape(res["product_system"]["name"]), ss["Title"]),
             Paragraph(html.escape(f"Scenario: {res['scenario']['name']} · FU: {res['total']['per']} · {pkg['generated_at']}"), body)]
    if pkg["synthetic"]:
        story.append(Paragraph("<b>SYNTHETIC — schema demonstration only; not a result.</b>", body))
    story.append(Spacer(1, 6))
    kpis = [["Core cradle-to-gate GWP100", f"{res['total']['value']:.2f} kgCO2e"]]
    if res.get("cell_level_subtotal") is not None:
        kpis.append(["Cell-level subtotal", f"{res['cell_level_subtotal']:.2f} kgCO2e"])
    if pkg.get("monte_carlo"):
        s = pkg["monte_carlo"]["statistics"]
        kpis.append(["Monte Carlo median (P5–P95)", f"{s['median']:.1f} ({s['p5']:.1f}–{s['p95']:.1f}) · {pkg['monte_carlo']['settings']['runs']} runs · seed {pkg['monte_carlo']['settings']['seed']}"])
    for p in res["contributions"]["by_provenance"]:
        kpis.append([f"Provenance — {p['label']}", f"{p['share']:.1%}"])
    origin = res["contributions"].get("by_factor_origin", [])
    if origin:
        kpis.append(["Emission factors from Indian sources", " · ".join(f"{p['label']} {p['share']:.1%}" for p in origin if p["key"] != "GLOBAL_PROXY")])
    kpis.append(["Engine / method", f"{res['engine']['version']} · {res['method']['id']}"])
    kpis.append(["Input hash", res["input_hash"][:32] + "…"])
    t = Table(kpis, colWidths=[70 * mm, 105 * mm])
    t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.4, colors.grey), ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#e2e8f0")),
                           ("FONTSIZE", (0, 0), (-1, -1), 8.5)]))
    story += [t, Spacer(1, 8), Paragraph("<b>Evidence narrative</b>", ss["Heading3"])]
    for p in pkg["narrative"]["paragraphs"]:
        story.append(Paragraph(html.escape(p["text"]) + (f" <font size=7 color='#475569'>[{', '.join(p['citations'])}]</font>" if p["citations"] else ""), body))
    story.append(Paragraph("<b>Contributions</b>", ss["Heading3"]))
    rows = [["ID", "Exchange", "Class", "kgCO2e", "Share"]]
    for r in res["contributions"]["by_exchange"]:
        rows.append([r["exchange_id"], Paragraph(html.escape(r["flow_name"]), body), r["provenance_class"].replace("_", " ").title(),
                     f"{r['value']:.3f}", f"{100 * r['value'] / res['total']['value']:.1f}%"])
    t2 = Table(rows, colWidths=[12 * mm, 95 * mm, 30 * mm, 20 * mm, 18 * mm], repeatRows=1)
    t2.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.3, colors.grey), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1f4e46")),
                            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white), ("FONTSIZE", (0, 0), (-1, -1), 7.5)]))
    story.append(t2)
    if pkg.get("validation"):
        story.append(Paragraph("<b>Validation</b>", ss["Heading3"]))
        vrows = [["Check", "Status", "Summary"]] + [[c["check_id"], c["status"], Paragraph(html.escape(c["summary"]), body)] for c in pkg["validation"]["checks"]]
        t3 = Table(vrows, colWidths=[38 * mm, 15 * mm, 122 * mm], repeatRows=1)
        t3.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.3, colors.grey), ("FONTSIZE", (0, 0), (-1, -1), 7.5)]))
        story.append(t3)
    story.append(Paragraph("<b>Limitations and data gaps</b>", ss["Heading3"]))
    for li in pkg["limitations"]:
        story.append(Paragraph("• " + html.escape(li), body))
    story.append(Paragraph("<b>Sources</b>", ss["Heading3"]))
    for s in pkg["sources"]:
        story.append(Paragraph(html.escape(f"[{s['source_id']}] {s['title']} — {s['publisher']} ({s.get('year') or ''}). {s.get('url') or ''}"), body))
    doc.build(story)
    return buf.getvalue()


def export_zip(pkg: dict) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("package.json", json.dumps(pkg, indent=2, ensure_ascii=False, default=str))
        z.writestr("reproduce.py", REPRODUCE_PY)
        z.writestr("report.html", export_html(pkg))
        z.writestr("report.pdf", export_pdf(pkg))
        z.writestr("workbook.xlsx", export_xlsx(pkg))
        for name, content in export_csv_bundle(pkg).items():
            z.writestr(f"csv/{name}", content)
        z.writestr("README.txt", (
            "HaritVahan reproducible result package\n"
            "=====================================\n"
            f"Study: {pkg['study'].get('title')}\nScenario: {pkg['deterministic_result']['scenario']['name']}\n"
            f"Core cradle-to-gate GWP100: {pkg['deterministic_result']['total']['value']:.6f} kgCO2e per {pkg['deterministic_result']['total']['per']}\n"
            f"Input hash: {pkg['deterministic_result']['input_hash']}\n\n"
            "Files: package.json (complete inputs, resolved inventory, results), reproduce.py (stdlib-only reconstruction),\n"
            "report.html / report.pdf (readable report), workbook.xlsx (Excel-friendly), csv/ (structured tables).\n"
            + ("\nSYNTHETIC DATA — illustrative only.\n" if pkg["synthetic"] else "")))
    return buf.getvalue()
