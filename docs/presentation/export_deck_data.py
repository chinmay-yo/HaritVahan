"""Export the figures used by the finale deck from a running HaritVahan API into deck_data.json.

Usage:  python docs/presentation/export_deck_data.py [http://127.0.0.1:8000/api/v1]
The API must be serving the seeded reference studies. Monte Carlo runs for the baseline and domestic-cell scenarios are started
if they do not exist yet (10,000 runs, seed 20261216), so the deck always shows the same numbers as the workbench.
"""
import json
import sys
import time
import urllib.request
from pathlib import Path

B = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000/api/v1"
OUT = Path(__file__).with_name("deck_data.json")
STUDY = "ST-LFP-CASE"


def get(p):
    return json.load(urllib.request.urlopen(B + p))


def post(p, body):
    req = urllib.request.Request(B + p, data=json.dumps(body).encode(), headers={"content-type": "application/json"}, method="POST")
    return json.load(urllib.request.urlopen(req))


def monte_carlo(scenario_id):
    runs = [r for r in get(f"/studies/{STUDY}/runs")["runs"] if r["kind"] == "MONTE_CARLO" and r["scenario_id"] == scenario_id]
    if not runs:
        job = post(f"/studies/{STUDY}/montecarlo", {"scenario_id": scenario_id, "runs": 10000, "seed": 20261216})
        job_id = job.get("job_id") or job.get("job", {}).get("job_id")
        for _ in range(600):
            status = get(f"/jobs/{job_id}")
            if status.get("status") in ("SUCCEEDED", "FAILED"):
                break
            time.sleep(0.5)
        runs = [r for r in get(f"/studies/{STUDY}/runs")["runs"] if r["kind"] == "MONTE_CARLO" and r["scenario_id"] == scenario_id]
    return get(f"/runs/{runs[0]['run_id']}")["result"]


def shares(result):
    return [(b["key"], round(b["share"], 4), round(b["value"], 3)) for b in result["contributions"]["by_provenance"]]


def main():
    monte_carlo("SC-BASELINE")
    monte_carlo("SC-DOMESTIC-CELLS")
    spread = post(f"/studies/{STUDY}/spread", {})
    calc = post(f"/studies/{STUDY}/calculate", {"scenario_id": "SC-BASELINE"})["result"]
    dom = post(f"/studies/{STUDY}/calculate", {"scenario_id": "SC-DOMESTIC-CELLS"})["result"]
    mc = monte_carlo("SC-BASELINE")
    val = get(f"/studies/{STUDY}/validation")
    eol = post(f"/studies/{STUDY}/calculate", {"scenario_id": "SC-EOL-BWMR-90"})["result"]["eol_extension"]
    nmc = post("/studies/ST-NMC811-VARIANT/calculate", {})["result"]
    elec = get("/reference/electricity")
    data = {
        "scenarios": [{"id": s["scenario_id"], "name": s["name"], "total": round(s["total"], 2), "unresolved": s["unresolved"], "mc": s["monte_carlo"]} for s in spread["scenarios"]],
        "baseline": {
            "total": calc["total"]["value"],
            "cell": calc["cell_level_subtotal"],
            "stages": [(b["key"], round(b["value"], 3), round(b["share"], 4), b["note"]) for b in calc["contributions"]["by_stage"]],
            "prov": shares(calc),
            "top": [(e["exchange_id"], e["flow_name"], round(e["value"], 2), e["provenance_class"]) for e in sorted(calc["contributions"]["by_exchange"], key=lambda e: -e["value"])[:8]],
            "flowcat": [(b["key"], round(b["value"], 2)) for b in calc["contributions"]["by_flow_category"]],
        },
        "domestic_prov": shares(dom),
        "mc": {
            "median": mc["statistics"]["median"], "p5": mc["statistics"]["p5"], "p95": mc["statistics"]["p95"], "cv": mc["statistics"]["cv"],
            "runs": mc["settings"]["runs"], "seed": mc["settings"]["seed"], "hist": mc["histogram"],
            "drivers": [(d["label"], round(d["spearman_rho"], 3), round(d["rho_squared_share"], 3)) for d in sorted(mc["sensitivity"], key=lambda d: -abs(d["spearman_rho"]))[:7]],
        },
        "validation": {"overall": val["overall"], "counts": val["counts"], "checks": [(c["check_id"], c["status"]) for c in val["checks"]]},
        "benchmark": [c for c in val["checks"] if c["check_id"] == "BENCHMARK"][0]["details"],
        "eol": {"process": eol["process_emissions"]["value"], "credits": eol["credits_total"], "net": eol["net"]},
        "nmc": {"total": nmc["total"]["value"], "cell": nmc["cell_level_subtotal"]},
        "cea_series": elec["historical_series"],
    }
    OUT.write_text(json.dumps(data, indent=1, default=str) + "\n", encoding="utf-8")
    print("wrote", OUT)


if __name__ == "__main__":
    main()
