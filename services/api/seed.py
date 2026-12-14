"""Seed the workbench with the case studies (idempotent)."""
from __future__ import annotations

from lca_core import METHOD_ID, reference
from lca_core.study import content_hash, seed_payload

from .db import Database

LFP_TEMPLATES = ["TPL-BASELINE", "TPL-DOMESTIC-CELLS", "TPL-MADE-IN-INDIA", "TPL-CEA-V21", "TPL-CEA-V20", "TPL-HV-PLANT", "TPL-GENERATION-ONLY",
                 "TPL-LOW-CARBON-SITE", "TPL-RECYCLED-CONTENT-2031", "TPL-NATURAL-GRAPHITE", "TPL-EOL-BWMR-90", "TPL-RAIL-DOMESTIC"]

SEEDS = [
    {"study_id": "ST-LFP-CASE", "ps": "PS-LFP-E2W3W-PACK", "templates": LFP_TEMPLATES, "status": "IN_REVIEW",
     "title": "Case study — LFP e-2W/3W battery pack assembled in India",
     "description": "Primary auditable case study (abstract §6 Phase 5): representative LFP pack per kWh, imported vs domestic cells, a Made-in-India "
                    "pathway with Indian cathode-material and aluminium data, CEA electricity scenarios with delivered-electricity corrections, "
                    "freight assumptions, recycled content and a separate EOL extension."},
    {"study_id": "ST-NMC811-VARIANT", "ps": "PS-NMC811-E2W3W-PACK", "templates": ["TPL-BASELINE", "TPL-DOMESTIC-CELLS", "TPL-LOW-CARBON-SITE",
                                                                                   "TPL-NATURAL-GRAPHITE", "TPL-EOL-BWMR-90"], "status": "DRAFT",
     "title": "Chemistry variant — NMC811 e-2W/3W battery pack",
     "description": "Chemistry comparison variant with the same structure as the LFP case; BatPaC/GREET composition and Peiseler cell scalar."},
    {"study_id": "ST-PT-SYNTHETIC", "ps": "PS-E2W-POWERTRAIN-SYNTH", "templates": ["TPL-BASELINE", "TPL-RECYCLED-CONTENT-2031"], "status": "DRAFT",
     "title": "SYNTHETIC — e-2W electric powertrain (schema demonstration, not a result)",
     "description": "Demonstrates the powertrain functional unit, per-kg reporting and the pack-vs-powertrain comparison block. "
                    "All component masses are synthetic placeholders."},
]


def seed(db: Database, workbench=None) -> list[str]:
    created = []
    for s in SEEDS:
        if db.study(s["study_id"]):
            continue
        raw = reference.case_study_raw(s["ps"])
        payload = seed_payload(raw, s["templates"])
        db.create_study(study_id=s["study_id"], title=s["title"], description=s["description"], product_system_type=raw["type"],
                        geography="IN", reference_year=2026, method_id=METHOD_ID, synthetic=bool(raw.get("synthetic")),
                        payload=payload, content_hash=content_hash(payload), note="Seeded case study (reference data v1.0.0)",
                        status=s["status"], seed=True)
        created.append(s["study_id"])
    if workbench is not None:
        # Stable IDs for the pre-computed runs: every freshly seeded database (one per serverless copy) then holds the same IDs.
        with db.seeding():
            for sid in created:
                st = db.study(sid)
                v = db.version(st["current_version_id"])
                for sc in v["payload"]["scenarios"]:
                    workbench.calculate(sid, sc["scenario_id"])
            if "ST-LFP-CASE" in created:
                import os
                prev = os.environ.get("HV_SYNC_JOBS")
                os.environ["HV_SYNC_JOBS"] = "1"
                try:
                    for scid in ("SC-BASELINE", "SC-DOMESTIC-CELLS", "SC-MADE-IN-INDIA"):
                        workbench.start_monte_carlo("ST-LFP-CASE", scid, 10_000, 20261216)
                finally:
                    if prev is None:
                        os.environ.pop("HV_SYNC_JOBS", None)
                    else:
                        os.environ["HV_SYNC_JOBS"] = prev
    return created
