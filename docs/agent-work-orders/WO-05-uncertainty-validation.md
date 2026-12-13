# Work Order: Monte Carlo, sensitivity and validation checks

## Goal
Reproducible 10,000-run Monte Carlo with drivers, plus the full validation suite including benchmark reproduction.

## Context
features.md P0.11–P0.12; methodology §4, §6.

## Owned module
`lca_core/uncertainty/`, `lca_core/validation/`.

## Inputs and contracts
`run_monte_carlo(inv, runs=10000, seed=20261216)`; `run_validation(ps, scenario)`.

## Required behaviour
1. Same seed and inputs reproduce identical statistics.
2. Spearman drivers link to exchanges, parameters and sources.
3. Checks report PASS/WARN/FAIL with details and affected inputs.
4. Benchmarks are compared only after scope matching; gaps are explained; inputs are never tuned.

## Non-goals
Engine internals.

## Acceptance criteria
- `tests/unit/test_montecarlo.py`, `tests/unit/test_validation.py` pass.
- Golden MC median for LFP baseline 91.686; reproduction status GAP_EXPLAINED.

## Commands to run
```bash
HV_NO_AUTOAPP=1 python3 -m pytest -q tests/unit/test_montecarlo.py tests/unit/test_validation.py
```

## Handover
Done.
