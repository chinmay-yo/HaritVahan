# Work Order: Inventory import, provenance rules and pedigree

## Goal
Imports produce canonical exchanges or explicit errors; provenance and pedigree rules are enforced.

## Context
features.md P0.3–P0.6; methodology §4–5; ADR-0007.

## Owned module
`lca_core/inventory/`, `lca_core/provenance/`, `lca_core/units.py`.

## Inputs and contracts
Import schema `GET /api/v1/reference/import-schema`; template `data/schemas/inventory_import_template.csv`.

## Required behaviour
1. Missing columns, schema drift, malformed rows, unknown units/sources/factors, negative quantities and duplicates are reported.
2. Indian Adapted needs an adaptation note and references; Global Proxy needs a reason and a future data target; nothing defaults to Indian Primary.
3. Pedigree-based uncertainty requires all five scores (PEDIGREE_REQUIRED).
4. Pedigree scores map to σ ln through the versioned matrix.

## Non-goals
Calculation engine.

## Acceptance criteria
- `tests/unit/test_importer_and_versioning.py`, `tests/unit/test_provenance_and_pedigree.py`, `tests/unit/test_units.py` pass.

## Commands to run
```bash
HV_NO_AUTOAPP=1 python3 -m pytest -q tests/unit
```

## Handover
Done. Partial or failed imports are never promoted (see WO-06).
