# Work Order: Analyst workbench (shell, design system, eight sections)

## Goal
A reviewer can complete the case study in the browser and trace any number to its source.

## Context
agents.md §7; features.md §7, §10, §12.2; ADR-0006, ADR-0012.

## Owned module
`apps/web/` only.

## Inputs and contracts
Typed client `apps/web/src/services/api.ts` against API v1; payload types `services/types.ts`.

## Required behaviour
1. Context bar always shows study, scenario, product system, functional unit, boundary, geography, grid factor, method and version.
2. Shared filters live in the URL and apply across Inventory, Results and Provenance with labelled subtotals.
3. Every result chart has a table view and a drill-down; provenance uses colour + texture + code.
4. Loading, empty, error, stale and partial states are handled; pack-vs-powertrain comparison is disabled with a reason.

## Non-goals
Backend code (requests go through work orders).

## Acceptance criteria
- `npm run typecheck`, `npm test` and `npm run build` succeed.
- Playwright journeys in `tests/e2e/` pass, including accessibility basics and layouts at 1920/1280/390 px.

## Commands to run
```bash
cd apps/web && npm run typecheck && npm test && npm run build && cd ../.. && HV_E2E=1 python3 -m pytest -q tests/e2e
```

## Handover
Done. Component examples at `#/components`.
