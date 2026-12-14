# Work Order: Cars section (screening cradle-to-grave comparison)

## Goal
A reviewer can compare ten popular cars sold in India over their lifetime and trace every figure to a source-register key. The cars are five electric cars, two strong hybrids and three petrol, diesel and CNG cars. The comparison is in g CO₂e/km by phase and by component, with a recyclability index out of 10.

## Context
- **Requirements:** features.md P2 (vehicle LCA) and agents.md, in particular that a modelled result is never labelled verified.
- **Method:** methodology.md §10.
- **Decisions:** ADR-0014 (scope, method, ninth section), ADR-0007 (contribution-weighted provenance), ADR-0008 (delivered electricity) and ADR-0013 (network renderer).

## Owned module
- **Model:** `lca_core/vehicles/` and `data/reference/vehicles.json`.
- **UI:** `apps/web/src/modules/cars/`.
- **API:** the four vehicle routes in `services/api/routes.py` and `application.py`.
- **Contracts:** `packages/contracts/schemas/Vehicle*.schema.json`.
- **Approved shared files:** new records in `data/reference/sources.json` (appended in the file's own format), plus `tokens.css` (`--phase-*`, `--seq-*`).

## Inputs and contracts
- **Recipes:** values are recipes, never bare numbers. The recipe forms are:
  - `{source, key, scale?, per?}`
  - `{mean: [...]}`
  - `{pack_delta_kwh, base}`
  - `{peer_ratio}`
  - `{mix}`
  - `{factor_ref}`
  - `{eol_ref}`
  - `{value, literal: true}`, for range bounds only.
- **Endpoints:** `GET /api/v1/vehicles`, `/vehicles/compare?grid=today|decarbonising|solar&lifetime_km=50000..400000`, `/vehicles/{id}` and `/vehicles/{id}/network`.
- **Schemas:** `VehicleCatalog`, `VehicleComparison`, `VehicleDetail` and `VehicleNetwork`. `VehicleNetwork` reuses the supply-chain node shape, with `gate_label`, `display_unit` "t" and `subject`.

## Required behaviour
1. Every value walks back to a register key or a core factor. Unflagged literals and unknown keys raise an error.
2. Phases add up to each car's total, and the component network reconciles to the lifetime total.
3. Battery factors come from the core engine's own pack results, and the battery node takes the pack result's dominant provenance class.
4. Grid settings move only the electric cars. Longer lifetimes spread production thinner.
5. Monte Carlo uses shared, seeded draws, so the pairwise probability that the electric car is lower is reproducible. Break-even is the first crossing of the cumulative curves within 6,00,000 km, otherwise none.
6. The recyclability index is 10 × (mass recovered as material) ÷ kerb mass. The avoided-burden credit is reported separately and never netted.
7. The page states that the figures are screening estimates, keeps its settings in the URL, and gives every chart a table view.

## Non-goals
- No change to the battery-pack engine, its results or its eight sections.
- No sales dashboards: sales figures only choose the cars.
- No manufacturer or "verified" claims.

## Acceptance criteria
- `tests/unit/test_vehicles.py`, `test_vehicle_contracts` and `test_cars_module_compares_explains_and_rejects_bad_settings` pass.
- `modules/cars/carsData.test.ts` passes.
- The browser test `test_cars_section_compares_explains_and_scores_recyclability` and the accessibility sweep over the Cars tabs pass.
- CAR-COMPOSITION, CAR-GLIDER and CAR-RECONCILE report PASS.

## Commands to run
```bash
HV_NO_AUTOAPP=1 python3 -m pytest -q tests/unit/test_vehicles.py tests/unit/test_vehicle_cards.py tests/contract tests/integration
cd apps/web && npm run typecheck && npm test && npm run build && cd ../..
HV_E2E=1 python3 -m pytest -q tests/e2e -k "cars or accessibility or adding_a_car"
```

## Handover
Done.

**Adding a car** to the curated list takes source records plus one entry in `vehicles.json`, with no code change.

**Adding a car in the workbench** (ADR-0015, follow-up to this order) needs no files at all: "Add a car" in the Cars header, a JSON car card, or `POST /api/v1/vehicles`. Added cars are stored in the database, marked "Added", and never change a curated car's result. Their export (`GET /api/v1/vehicles/{id}/card`) holds what to copy into the reference data to make one permanent. If you change `lca_core/vehicles/drafts.template()`, regenerate `apps/web/src/modules/cars/cardTemplate.fixture.json`; a unit test fails until you do.

**Next safe tasks:**
- Teardown or manufacturer mass data in place of the templates.
- Maker-specific assembly energy.
- Battery replacement and degradation.
- A state-level grid choice for charging.
- A review step that approves an added car's pending sources and promotes it into the curated list.
