# Work Order: Deterministic engine and India scenarios

## Goal
GHG = Σ A × EF with component-level contributions that reconcile to 1e-9, under every scenario template.

## Context
features.md P0.7–P0.9; methodology §2–3; ADR-0004, ADR-0008, ADR-0009.

## Owned module
`lca_core/calculation/`, `lca_core/scenarios/`.

## Inputs and contracts
`resolve(ps, scenario)` → `ResolvedInventory`; `calculate(inv)` → DeterministicResult schema.

## Required behaviour
1. CEA v22/v21/v20 with T&D, CH₄/N₂O and upstream components; conservative edition blocked; user site factor needs a justification.
2. Imported vs domestic cells; rail without a factor marks road legs unresolved.
3. Unresolved exchanges are excluded with warnings, never zero.
4. EOL extension is reported separately and never alters the core total.

## Non-goals
API and UI.

## Acceptance criteria
- `tests/unit/test_engine.py` (direction, ×1000 guard, reconciliation, EOL separation) passes.
- Golden totals: LFP baseline 90.110920, domestic cells 101.674679.

## Commands to run
```bash
HV_NO_AUTOAPP=1 python3 -m pytest -q tests/unit/test_engine.py tests/regression
```

## Handover
Done. Brightway adapter is a slot only (ADR-0004).
