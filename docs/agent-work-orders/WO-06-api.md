# Work Order: Versioned API, persistence and exports

## Goal
Every P0 journey can be completed through `/api/v1` with immutable versions and runs.

## Context
features.md P0.1, P0.13, §11; ADR-0002, ADR-0003.

## Owned module
`services/api/`, `lca_core/reporting/`, `lca_core/study/`.

## Inputs and contracts
OpenAPI at `/api/v1/openapi.json` (43 paths); request models in `services/api/schemas.py`.

## Required behaviour
1. Copy-on-write versions with 409 on stale bases; triggers forbid updates to versions, runs and raw artifacts.
2. Monte Carlo runs as a job with progress.
3. Exports (JSON, CSV, XLSX, HTML, PDF, ZIP with reproduce.py) serialise the saved snapshot.
4. Read-only mode and bearer-token mode for edits; CSP and security headers.

## Non-goals
Domain maths.

## Acceptance criteria
- `tests/integration/`, `tests/contract/`, `tests/security/` pass.
- `reproduce.py` inside the ZIP prints MATCH.

## Commands to run
```bash
HV_NO_AUTOAPP=1 python3 -m pytest -q tests/integration tests/contract tests/security
```

## Handover
Done. Added server-side filtered subtotals, override bounds and readable inactive reasons for the UI.
