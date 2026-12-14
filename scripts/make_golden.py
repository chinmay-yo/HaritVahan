#!/usr/bin/env python3
"""Regenerate the regression fixture tests/fixtures/golden_results.json.

Only run this deliberately after a reviewed methodology/data change; the regression test fails on any
unexpected change to these values (agents.md §8: never waive a scientific regression silently).
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from lca_core import ENGINE_VERSION, reference  # noqa: E402
from lca_core.calculation import calculate  # noqa: E402
from lca_core.scenarios import resolve, scenario_from_template  # noqa: E402
from lca_core.uncertainty import run_monte_carlo  # noqa: E402

TEMPLATES = ["TPL-BASELINE", "TPL-DOMESTIC-CELLS", "TPL-MADE-IN-INDIA", "TPL-CEA-V21", "TPL-CEA-V20", "TPL-HV-PLANT", "TPL-GENERATION-ONLY",
             "TPL-LOW-CARBON-SITE", "TPL-RECYCLED-CONTENT-2031", "TPL-NATURAL-GRAPHITE", "TPL-EOL-BWMR-90", "TPL-RAIL-DOMESTIC"]


def main() -> int:
    out = {"engine_version": ENGINE_VERSION, "factor_library": reference.factor_library_version(), "results": {}}
    for psid in reference.CASE_STUDY_FILES:
        ps = reference.case_study(psid)
        out["results"][psid] = {}
        for t in TEMPLATES:
            inv = resolve(ps, scenario_from_template(t))
            r = calculate(inv)
            entry = {"total": r["total"]["value"], "cell_level_subtotal": r["cell_level_subtotal"],
                     "provenance": {p["key"]: p["share"] for p in r["contributions"]["by_provenance"]},
                     "factor_origin": {p["key"]: p["share"] for p in r["contributions"]["by_factor_origin"]},
                     "unresolved": sorted(u["exchange_id"] for u in r["unresolved"])}
            if r["eol_extension"]:
                entry["eol_net"] = r["eol_extension"]["net"]
            out["results"][psid][t] = entry
        mc = run_monte_carlo(resolve(ps, scenario_from_template("TPL-BASELINE")), runs=10_000, seed=20261216)
        out["results"][psid]["MC-BASELINE-10000-20261216"] = {"median": mc["statistics"]["median"], "p5": mc["statistics"]["p5"],
                                                               "p95": mc["statistics"]["p95"]}
    path = ROOT / "tests" / "fixtures" / "golden_results.json"
    path.write_text(json.dumps(out, indent=2) + "\n")
    print(f"wrote {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
