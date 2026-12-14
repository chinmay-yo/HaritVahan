# Implementation guide

What each HaritVahan feature does, how it is built, and which tests prove it. Feature numbering follows `features.md`; module boundaries follow `agents.md` §4. File paths are relative to the repository root.

- [1. System at a glance](#1-system-at-a-glance)
- [2. P0 features](#2-p0-features)
- [3. P1 features](#3-p1-features)
- [4. Cars section (P2, ADR-0014; adding a car, ADR-0015)](#4-cars-section-p2-adr-0014)
- [5. Workbench interface](#5-workbench-interface)
- [6. Non-functional requirements](#6-non-functional-requirements)
- [7. Bloomberg patterns adopted and dropped](#7-bloomberg-patterns-adopted-and-dropped)
- [8. Delivery: container, CI, deployment, release](#8-delivery-container-ci-deployment-release)
- [9. Tests](#9-tests)
- [10. Known gaps and next steps](#10-known-gaps-and-next-steps)

## 1. System at a glance

| Layer | Technology | Location |
|---|---|---|
| Domain (science) | Python 3.13, Pydantic 2 (strict models), NumPy | `lca_core/` |
| API and persistence | Starlette 1.7, uvicorn, SQLite (WAL, append-only triggers) | `services/api/` |
| Workbench | React 19, TypeScript 6, esbuild, CSS modules, hand-built SVG/CSS charts | `apps/web/` |
| Reference data | JSON built from a source register with locators | `data/reference/`, `scripts/build_reference_data.py` |
| Contracts | JSON Schema (contract 1.0.0), OpenAPI 3.1 | `packages/contracts/`, `/api/v1/openapi.json` |

The rule that holds everything together: **a number cannot enter the model without a source record.** `scripts/build_reference_data.py` reads every value through `sv(source_id, key)` from `data/reference/sources.json`, where each value carries a locator (table, page or figure). Factors, parameters, case studies and benchmarks are generated from those values, and CI fails if the generated data drifts.

## 2. P0 features

### P0.1 Study workspace and versioning

**What.** Create, open, duplicate, edit, archive and restore studies. Each study stores its product system, functional unit, boundary, geography, reference year, method, scenario set, inventory and status. Every change creates a new immutable version; every calculation is saved as an immutable run; versions can be compared.

**How.**
- `services/api/db.py`: tables `studies`, `study_versions`, `runs`, `jobs`, `raw_artifacts`, `ingestion_runs`, `annotations`, `audit_log`, `user_sources`, `user_templates`. SQLite triggers raise on `UPDATE`/`DELETE` of versions, runs and raw artifacts and keep the audit log append-only. `add_version` raises `ConflictError` (HTTP 409) when the base version is not current.
- `lca_core/study/service.py`: a version payload is `{product_system, scenarios, baseline_scenario_id}` with a SHA-256 content hash. `apply_patch` supports `update_exchange` (quantity edits must keep the original value), `add_exchange`, `remove_exchange`, `update_parameter`, `add_scenario`, `update_scenario`, `remove_scenario` (baseline protected), `set_baseline_scenario`, `update_scope` (whitelisted fields) and `import_exchanges`. Every patched payload is re-validated.
- `services/api/application.py` `calculate()`: resolves and calculates, then looks for an existing run with the same study, version, scenario and input hash; identical inputs return the same snapshot, changed inputs create a new run and never overwrite the old one.
- UI: "New study" (sidebar and Studies page) opens a five-step wizard (`apps/web/src/modules/study/NewStudyWizard.tsx`): what to assess (product-system cards with a small chain diagram), name and context, starting data (curated inventory, or a CSV/JSON file checked live before anything is created, then appended or used instead), scenarios grouped by lever (origin, grid, materials, freight, end of life) and a review with "Change" links. `StudiesPage.tsx` lists studies (open, duplicate, archive with confirmation) above one tabbed panel for the selected study: *Details* (metadata, scope editing as a new version), *Versions and runs* (version timeline, version diff `GET …/versions/{vid}/diff`, result comparison across versions via `POST /compare/runs`, saved runs with input hashes) and *Notes and audit* (reviewer notes, audit history).

**Tests.** `tests/integration/test_api_workflows.py::test_journey_a_create_edit_calculate_reproduce`, `::test_immutability_enforced_in_database`; `tests/unit/test_importer_and_versioning.py`; browser `test_journey_a_create_study_add_exchange_and_reproduce` (walks the wizard) and `test_wizard_checks_a_file_before_anything_is_created`.

### P0.2 Product system and boundary

**What.** Battery-pack and electric-powertrain product systems with explicit functional units; a five-stage cradle-to-gate core; use, maintenance and end of life outside it; EOL only as a separate extension; pack-versus-powertrain comparison blocked.

**How.**
- `lca_core/domain/models.py`: `ProductSystem` (`type` BATTERY_PACK or ELECTRIC_POWERTRAIN), `FunctionalUnit`, `Boundary` (included and excluded stages, gate description, cut-off rule), `DeclaredMasses`.
- Case studies: LFP pack (`data/reference/case_studies/lfp_e2w3w_pack.json`, 26 exchanges), NMC811 pack (23 exchanges), synthetic e-2W powertrain (`data/samples/powertrain_e2w_synthetic.json`, 12 exchanges, per-kg figure over 11.5 kg).
- `lca_core/calculation/engine.py` raises `CalculationError` for a non-core stage in the core result. `lca_core/calculation/eol.py` computes the extension separately and never touches the core total.
- `lca_core/validation/comparability.py` blocks comparisons when type, functional unit, boundary, method or scope filter differ, and warns on chemistry differences, synthetic data, EOL on one side only and different unresolved sets.
- UI: boundary list on the Overview, boundary diagram on Methodology (`modules/common/Boundary.tsx`), EOL tab marked "separate", and a pre-check in `modules/results/Compare.tsx` that disables the cross-study compare button with the functional-unit reason before any request is sent.

**Tests.** `tests/unit/test_engine.py` (boundary and EOL separation), `tests/unit/test_validation.py` (comparability), browser `test_pack_versus_powertrain_comparison_is_blocked_with_a_reason`.

### P0.3 Bill of materials and process inventory

**What.** Materials, components, energy, waste and freight as structured exchanges with quantity, unit, stage, geography, year and sources; original values kept beside canonical values; documented exclusions; manual entry and CSV/JSON import; mass-balance checks.

**How.**
- `Exchange` and `QuantitySpec` (`lca_core/domain/models.py`): modes LITERAL (original value, unit, conversion method and factor, canonical value), PARAM (linked to a product-system parameter), TRANSPORT (mass × distance ÷ load) and UNRESOLVED (with a reason).
- `lca_core/units.py`: unit registry by dimension (mass, energy, power, distance, transport, container transport, fraction, gas-tagged emissions); `convert`, `convert_compound`, `check_factor_applies`. Incompatible dimensions raise; TEU-km never converts to tonne-km.
- `lca_core/inventory/importer.py`: `parse_inventory_file` maps CSV or JSON rows to canonical exchanges and reports missing columns, schema drift, malformed rows, unknown units, sources and factors, negative quantities, duplicates and provenance-rule violations, with status SUCCEEDED, PARTIAL or FAILED.
- Manual entry ("Add exchange" on Inventory, a dialog from `modules/inventory/ImportPanels.tsx`) builds a one-row CSV and sends it through the same import endpoint, so the same server-side rules apply. The form never defaults a provenance class and asks for the adaptation note, proxy reason and future data target, pedigree scores or range evidence as required.
- Mass balance: validation check `MASS_BALANCE` compares inventory mass to declared cell and pack masses (±2%) and reports differences instead of adjusting quantities. Exclusions (`Exclusion` with type CUT_OFF, DESIGN or BOUNDARY, reason and evidence) are listed in results, on Methodology and in every export.

**Tests.** `tests/unit/test_units.py`, `tests/unit/test_importer_and_versioning.py`, `tests/unit/test_validation.py` (mass balance), browser journey A (manual entry).

### P0.4 Source registry and ingestion

**What.** A register of sources with publisher, title, URL, type, access method, licence, allowed use, attribution, dates, version, geography, units and limitations; immutable raw snapshots; failed and partial imports visible and never promoted.

**How.**
- `data/reference/sources.json` (30 records) with `values_used`; `SourceRecord` model. User sources (`POST /reference/sources`) start as PENDING_APPROVAL and cannot reuse a register ID.
- `Workbench.ingest` stores the uploaded bytes as an immutable raw artifact (SHA-256), parses them, and creates a new version only if the import SUCCEEDED; otherwise the ingestion record keeps the report and the note "failed or partial imports never overwrite the last known good inventory". Uploads above 2 MiB are rejected.
- Exports carry source metadata only (`raw_content_included: false`); restricted sources are marked "cite only".
- `POST /api/v1/ingest/validate` runs the same parser on an uploaded file and returns the report and a preview of the rows; it stores nothing and creates no version. The wizard and the import dialog call it as soon as a file is chosen, so problems show before anything is imported.
- UI: Provenance → Source register (search, CSV export of metadata, add-source form), the source drawer (`modules/provenance/SourceDrawer.tsx`: metadata, values used with locators, usage by exchange and factor), and the import dialog on Inventory (drop zone, append or replace, live check with a valid-rows bar and the first problems, then upload, report and history; replacing asks for confirmation).

**Tests.** `tests/integration/test_api_workflows.py::test_ingestion_failure_never_overwrites_last_good`, `::test_inventory_validation_checks_without_side_effects`, `tests/security/test_security_and_licences.py`, browser `test_failed_import_never_replaces_the_inventory`.

### P0.5 Provenance classification

**What.** Every exchange is Indian Primary, Indian Adapted or Global Proxy (or explicitly unresolved), with definitions, adaptation notes, proxy reasons and contribution-weighted shares.

**How.**
- `lca_core/provenance/rules.py`: `validate_exchange_provenance` returns MISSING_CLASS, MISSING_SOURCE, ADAPTED_WITHOUT_NOTE, PROXY_WITHOUT_REASON, SYNTHETIC_AS_PRIMARY, PRIMARY_NOT_INDIAN, GEO_SCORE_OPTIMISTIC and UNRESOLVED_NO_REASON.
- Share method (ADR-0007), implemented in `engine.py`: positive characterised contributions attributed per factor component, using the least India-specific of the exchange and component classes; credits excluded from the denominator; row counts never used. `blended_framework` is set whenever proxies or adapted inputs remain.
- Second lens (ADR-0016): `contributions.by_factor_origin` groups the same positive contributions by the emission-factor component's own class (else the factor's provenance hint, else Global Proxy). `factor_origin_method` explains it. It is shown beside the classes and never instead of them.
- UI: the Overview "Where the data comes from" strip and plain-language sentence, with an "Emission factors alone" line beneath; Provenance → Classes and mix (with "Where the emission factors come from"), Proxy replacement plan (reason and future evidence per proxy, ordered by contribution); provenance badges everywhere use colour, texture and a code.

**Tests.** `tests/unit/test_provenance_and_pedigree.py`, `tests/unit/test_engine.py` (shares reconcile), `tests/unit/test_indian_data.py` (Indian factors, the second lens), browser overview test.

### P0.6 Pedigree matrix and uncertainty inputs

**What.** Five pedigree scores per input mapped to lognormal spread by a versioned matrix; justified ranges where evidence gives bounds; nothing invented.

**How.**
- `lca_core/provenance/pedigree.py`: ecoinvent v3 table (Weidema et al. 2013), basic variance 0.0006 (0.12 for transport), `pedigree_sigma`, `describe` (variances, σ ln, GSD, GSD²).
- `UncertaintySpec` validators require a justification for ranges and a reason for NOT_QUANTIFIED. The importer rejects a pedigree-based distribution without scores (`PEDIGREE_REQUIRED`).
- UI: pedigree block in the exchange drawer (scores with criteria text and σ/GSD), Provenance → Pedigree matrix (heatmap table for exchanges and factors, variance mapping table).

**Tests.** `tests/unit/test_provenance_and_pedigree.py`, `test_pedigree_lognormal_without_scores_is_rejected`.

### P0.7 India electricity model

**What.** CEA v22/v21/v20 factors with original and converted units, delivered-electricity correction, CH₄/N₂O and upstream with no double counting, user low-carbon site only as a labelled assumption, conservative value blocked.

**How.**
- `lca_core/scenarios/electricity.py` `resolve_electricity(location, settings)`: composite factor with components `co2_delivered` (CO₂ ÷ (1 − L), Indian Primary), `ch4_combustion` and `n2o_combustion` (IPCC 2006 ratios, AR6 GWP, Indian Adapted) and `upstream_fuel_chain` (+7.89% of direct CO₂, Global Proxy). Options: T&D 17.7% (all-India), 3.55% (HV transmission only) or none; China grid as published; Germany for benchmark reproduction. The blocked edition raises `ElectricityModelError`.
- Scenario settings validated in `ScenarioSettings` (user factor requires a justification of at least 10 characters).
- UI: Scenarios → Electricity group, India electricity model panel (editions table with blocked row, CEA trend chart, T&D options, gas and upstream methods with sources); electricity drawer from the Overview.

**Tests.** `tests/unit/test_engine.py` (lower factor never raises electricity GHG; ×1000 guard; double counting), validation `GRID_DIRECTION`, `ELECTRICITY_ACCOUNTING`.

### P0.8 Cell origin, chemistry and freight scenarios

**What.** Imported vs domestic cells (distinct from domestic pack assembly), a Made-in-India pathway for cell materials, LFP and NMC811, freight modes and assumed distances, recycled content as an inventory scenario; every scenario records owner, confidence and sources.

**How.**
- `lca_core/scenarios/resolver.py` `resolve(ps, scenario)`: exchanges with `active_when` switch between imported and domestic cell electricity and the sea leg, and between imported and India-made cathode material and aluminium (`material_sourcing`, ADR-0016); parameter overrides are checked against bounds and the overridable flag; RAIL marks road legs unresolved because no Indian rail factor is sourced; a product system without India-made alternatives warns `NO_LOCALISED_ALTERNATIVES`.
- `ScenarioSettings.material_sourcing` (`IMPORTED` or `INDIA_LOCALISED`) is refused with imported cells, because imported cells bring their own materials. The scenario editor moves the two choices together.
- Indian factors (`scripts/build_reference_data.py` `build_indian_factors`): `EF-AL-IN` from the CCTS baselines of all 8 smelters and 5 refineries with NALCO's alumina ratio, `EF-STEEL-IN` (Ministry of Steel), `EF-STAINLESS-IN` (Jindal Stainless), `EF-LFP-CAM-IN` (Verma et al. 2026, stoichiometric conversion with IUPAC atomic weights). Pack steel and stainless use them in every scenario as Indian Adapted exchanges.
- 12 templates (`data/reference/scenario_templates.json`): baseline, domestic cells, Made in India, CEA v21, CEA v20, HV-connected plant, generation-only comparison, low-carbon site, recycled content 20%, natural graphite, EOL BWMR 90%, rail.
- UI (`modules/scenarios/ScenariosPage.tsx`): grouped controls; parameter overrides show study value, bounds and "assumed distance" labels; a sticky change list shows every difference before anything is saved; "Save as new scenario" or "Update this scenario" (baseline protected) create a new version and report the result delta; templates can be applied to the draft or saved from a scenario.

**Tests.** resolver and engine unit tests, `tests/unit/test_indian_data.py`, golden regression across all templates, `test_made_in_india_pathway_is_explained_and_guarded`, browser `test_journey_b_scenario_builder_lists_changes_and_saves_a_new_version` and `test_made_in_india_materials_move_the_cells_too`.

### P0.9 Deterministic calculation engine

**What.** GHG = Σ A × EF with method metadata, contributions that reconcile to the total, explicit errors instead of zeros.

**How.** `lca_core/calculation/engine.py` `calculate(inv)` multiplies each included exchange's quantity by each factor component (gas amount × GWP), aggregates by exchange, stage, material, group, flow category, scope level, gas, data status, characterisation basis and provenance, checks reconciliation (1e-9), and returns engine name/version/adapter, method, factor-library and electricity-model versions and the input hash. `adapters.py` puts it behind `LcaCalculationAdapter` (ADR-0004).

**Tests.** `tests/unit/test_engine.py`, `tests/regression/test_golden_and_reference.py` (3 product systems × 11 templates), performance budget for 1,000 exchanges.

### P0.10 Contribution analysis

**What.** Headline with functional unit and boundary; stage, material/component, electricity and freight contributions; scenario comparison with absolute and percentage deltas; provenance share; validation status; every chart drillable.

**How.**
- API: `POST /studies/{id}/compare` returns comparability, deltas by exchange and stage, absolute and relative change and the list of changed variables; the inventory endpoint computes filtered subtotals server-side so the UI never sums contributions.
- UI (`modules/results/`): `Contributions.tsx` (stage, flow category, exchange with shared filters, material, group, gas), `Compare.tsx` (waterfall by stage, changed-variable list, exchange deltas), each wrapped in `ChartFrame` with unit, scenario, boundary, method, data-basis note and a Chart/Table switch; bars open drawers (`ResultDrawer.tsx`) listing the exchanges and components behind them.
- Supply-chain network (ADR-0013). `lca_core/reporting/network.py` `build_supply_chain` turns the resolved inventory and its contributions into an in-tree rooted at the factory gate: each included exchange is a node with its own contribution, hubs collect the cell plant, pack plant and assembly (powertrain: motor, controller, charger, DC-DC), and freight legs sit between hubs in shipping order (sea, rail, road). Link width is the CO₂e a link carries, so the gate equals the core total; excluded and unresolved exchanges are ghost nodes with no value, never zero; inactive ones are listed. The cell hub follows the cell plant's grid (China or Tamil Nadu). `GET /api/v1/studies/{id}/supply-chain` (schema `SupplyChain.schema.json`) serves it. The UI (`modules/network/`) draws it compact on the Overview and in full as the default Inventory tab: pure layout in `layout.ts` (columns by distance to the gate, tidy-tree order, small inputs folded into one expandable node, responsive node widths), measured label fitting in `measure.ts`, particles that flow toward the gate with a pause button and no motion under reduced-motion settings, hover and focus that light the path to the gate, shared filters that dim non-matching exchanges, drill-down on every node and a table view.

**Tests.** browser journeys B, the shared-filter test and `test_supply_chain_network_flows_explains_and_drills_down`; `test_filtered_inventory_subtotal_is_computed_server_side`; `tests/unit/test_network.py` (reconciliation in six scenarios, every exchange placed once, in-tree shape, link value equals throughput, ghosts carry no value, cell-plant region, freight order, powertrain hubs); `test_supply_chain_reconciles_and_moves_the_cell_plant`; contract `test_supply_chain_and_inventory_validation_contracts`; `apps/web/src/modules/network/layout.test.ts`.

### P0.11 Monte Carlo uncertainty and sensitivity

**What.** 10,000 runs with a recorded seed, median and P5–P95, rank-correlation drivers linked to inputs and sources, within-scenario uncertainty separate from scenario spread.

**How.**
- `lca_core/uncertainty/montecarlo.py` `run_monte_carlo(inv, runs=10000, seed=20261216)`: vectorised sampling with NumPy PCG64; lognormal-pedigree, triangular, uniform and normal inputs; each factor component sampled once per run and shared; NOT_QUANTIFIED inputs held fixed and listed; statistics, 40-bin histogram, Spearman ρ and ρ² share per input, cell-level interval.
- API: `POST /studies/{id}/montecarlo` returns a job (thread pool, synchronous on serverless); `POST /studies/{id}/spread` returns deterministic totals for every scenario plus their Monte Carlo intervals where run.
- UI: Overview interval strip (or an empty state with a run button); Results → Uncertainty (histogram with markers, statistics table, settings and input hash, run form with progress bar and validation), Sensitivity (tornado, one-sided when every driver raises the total; drivers open a drawer with distribution, exchange and sources), Scenario spread (dots for deterministic totals, whiskers for within-scenario intervals, never merged). A Monte Carlo run whose input hash differs from the current result is labelled stale and is not exported.

**Tests.** `tests/unit/test_montecarlo.py` (seed reproducibility), golden Monte Carlo statistics, performance budget, browser `test_journey_d_monte_carlo_with_progress_and_sensitivity`.

### P0.12 Validation and benchmarks

**What.** Unit, mass, quantity, provenance, cut-off, direction, monotonicity, electricity, characterisation, synthetic, source, plausibility, reconciliation, EOL-separation, benchmark and regression checks; benchmark comparison only after scope matching; no tuning.

**How.**
- `lca_core/validation/checks.py` `run_validation(ps, scenario)` returns PASS/WARN/FAIL/INFO with summary, details and affected inputs; the API adds a regression check against golden fixtures for unmodified seeded studies.
- `lca_core/validation/benchmarks.py`: `benchmark_matching` (functional unit, chemistry, boundary, geography, method), `corridor_assessment`, `reproduce_benchmark` (EES 2025 LFP cell at cell scope with the German grid and 75/25 graphite; component-level gaps and explanation).
- UI (`modules/validation/`): grouped checks with expandable details, generic tables for any detail payload, reviewer notes per warning, corridor chart with level matching, benchmark records with scope fields, on-demand reproduction.

**Tests.** `tests/unit/test_validation.py`, browser `test_journey_e_validation_and_reproducible_export`.

### P0.13 Evidence drill-down and export

**What.** Headline → contribution → exchange → source and method; exports of the full study and result in CSV/JSON and readable PDF/HTML, matching the saved snapshot and labelling gaps, proxies, assumptions, exclusions, licences and synthetic records.

**How.**
- Drill-down: the URL `drill` parameter opens drawers for the total (formula, stage table, reconciliation, snapshot identity), stages, provenance classes, materials, groups, electricity, drivers, exchanges (quantity with originals, factor components, contribution, provenance, pedigree, sources, notes), sources and checks.
- `lca_core/reporting/export.py`: `build_package` (study, product system, scenario, parameters, resolved inventory, deterministic result, Monte Carlo, validation, narrative, factors, source metadata, limitations, synthetic flag, reproduction block), CSV bundle, XLSX workbook (openpyxl), HTML (Jinja2 with inline SVG), PDF (reportlab), ZIP with a standard-library `reproduce.py` that recomputes the total from the package and prints MATCH.
- UI: Methodology & Export page with one card per format.

**Tests.** `tests/integration/test_export_reconciliation.py`, browser journey E (downloads the ZIP and checks the total and reproduction block).

## 3. P1 features

| Feature | Status | How |
|---|---|---|
| Literature/source search | Implemented for the register | `GET /search` over studies, exchanges, scenarios, sources, factors and benchmarks; Ctrl K palette (`app/CommandPalette.tsx`). Full-text document search is future work. |
| Citation-grounded AI summaries | Deferred by design | A template narrative with citations covers the need without a language model (ADR-0011). |
| Saved scenario templates | Implemented | `POST /studies/{id}/templates`; templates apply to the scenario draft. |
| Advanced visual comparison | Implemented: pedigree heatmap, tornado, uncertainty distribution, waterfall, scenario spread, dumbbells, and an animated supply-chain network whose link widths carry CO₂e | `components/charts/`, `modules/network/` (ADR-0013). |
| Reviewer annotations | Implemented | `annotations` table, notes on studies, exchanges and validation checks, open/resolved status, written to the audit log. |
| Excel-friendly workbook | Implemented | XLSX export with inventory, sources, scenario, results, uncertainty and validation sheets. |
| More product variants | NMC811 variant; powertrain schema (synthetic) | Case-study files; more variants are data additions. |
| More impact categories | Not implemented | GWP100 only. |
| Advanced access control | Basic | Read-only demo mode and bearer token for edits; roles are future work. |

## 4. Cars section (P2, ADR-0014)

**What.** A screening, cradle-to-grave comparison of ten popular cars sold in India:

- five battery-electric cars from five brands (MG Windsor EV, Tata Nexon EV 45, Mahindra XEV 9e, Maruti e Vitara, VinFast VF 6);
- the best-selling petrol, diesel and CNG cars (Maruti Swift, Mahindra Scorpio-N, Maruti Ertiga);
- the two best-selling strong hybrids (Toyota Innova Hycross, Urban Cruiser Hyryder).

Results are given in g CO₂e/km and t CO₂e per car, split into battery, the rest of production, driving and maintenance, with three electricity settings and four lifetimes. Each car is broken down component by component and gets a recyclability index out of 10. Every figure is labelled as a screening estimate, not a verified result for these models.

**How.**

*Data.*

- `data/reference/vehicles.json` holds the ten cars plus materials, component templates, Monte Carlo ranges and grid scenarios. It contains no bare numbers. Each value is a recipe that points into `data/reference/sources.json`: a `{source, key}` pair (optionally scaled or per kWh), a mean of several, a battery-size adjustment, a peer-ratio estimate, a recycled-content mix, a factor from the core register (`factor_ref`) or an end-of-life credit (`eol_ref`).
- Literals are allowed only as flagged range bounds.
- The source register gained 44 records (74 in total). Among them are manufacturer specification pages, Autocar India road and mileage tests, FY2026 sales lists, and factors for steel, aluminium, glass, polymers, fuels and grids. `SRC-HV-VEHICLE-ASSUMPTIONS` holds the team's assumptions (75 values, each with a range). Six Indian records followed with ADR-0016 (80 in total).

*Model.*

- `lca_core/vehicles/data.py` resolves recipes into `Value`s with unit, range, provenance class, data status, source IDs and a human-readable derivation. It rejects unknown sources, unknown keys and unflagged literals.
- `lca_core/vehicles/model.py`:
  - **Battery:** kWh × the core engine's own LFP and NMC811 pack results.
  - **Components:** templates sized from each car's specification; the body takes the rest of the kerb weight.
  - **Materials and assembly:** material factors, plus Maruti Suzuki's reported Scope 1+2 per vehicle for assembly.
  - **Driving:** fuel well to wheel (IPCC 2006 plus fuel supply; petrol is E20), or electricity at the plug with charging and grid losses.
  - **Maintenance:** tyres, 12 V batteries, oil and fluids.
  - **End of life:** the recyclability index and a separate avoided-burden credit.
  - **Monte Carlo:** 10,000 shared triangular draws.
  - **Comparisons:** cumulative curves and break-even distances.
  - **Checks:** CAR-COMPOSITION, CAR-GLIDER and CAR-RECONCILE.
- `lca_core/vehicles/network.py` turns one car into an in-tree for the supply-chain renderer:
  - **Root:** "Lifetime total".
  - **Hubs:** production, use and maintenance, with production split into powertrain and battery, body and chassis, and interior and electrics.
  - **Leaves:** component, energy, use and maintenance nodes. The gate reconciles to the car's total.

*API.* `GET /api/v1/vehicles`, `/vehicles/compare?grid=&lifetime_km=`, `/vehicles/{id}` and `/vehicles/{id}/network`, with JSON Schemas `VehicleCatalog`, `VehicleComparison`, `VehicleDetail` and `VehicleNetwork`. Bad settings return 400 and unknown cars 404.

*UI.* `apps/web/src/modules/cars/` is a ninth navigation section (shortcut 9). Its settings and selection live in the URL. The page has a car strip with every car's g/km, Monte Carlo range, phase split and index, then four tabs:

- **Compare:**
  - phase bars with whiskers;
  - computed findings;
  - "What cleaner electricity does", a dot plot of the three grids against the hybrid and combustion band;
  - cumulative lifetime curves with the break-even point and a comparison picker;
  - an EV-by-other probability grid.
- **Inside a car:**
  - the car drawn by the supply-chain `NetworkSvg` in tonnes, with a sticky detail panel of materials, recovery and sources;
  - a component heat map for all cars on fixed, roughly ×2.5 steps.
- **End of life:**
  - index rings;
  - recovered and lost mass by material;
  - an index by component;
  - the credit, shown separately.
- **Sources and method:**
  - every input with provenance, source and derivation;
  - the claimed-to-real-world step;
  - material factors;
  - checks;
  - the boundary.

The phase palette and the sequential teal ramp were validated for colour-vision deficiency in both themes. Every chart has a table view.

**Tests.**

- `tests/unit/test_vehicles.py` (33 tests): every value walks back to a register key, recipe rejection, selection rules, mass balance, reconciliation of phases and network, hand-checked use-phase figures, grid ordering, break-even crossing, index bounds, Monte Carlo reproducibility, pack factors equal to the engine's, and a provenance class on every value.
- Contract test `test_vehicle_contracts`.
- Integration test `test_cars_module_compares_explains_and_rejects_bad_settings`.
- Web tests in `modules/cars/carsData.test.ts`.
- Browser test `test_cars_section_compares_explains_and_scores_recyclability`; the accessibility sweep now includes the four Cars tabs.

### Adding a car (ADR-0015)

**What.** "Add a car" in the Cars header opens a four-step dialog: The car, Sources, Figures, Check and add. The car then joins every view of the comparison, marked "Added". The ten curated cars and their results do not change. The same thing works through the API, or by dropping in a car card, a small JSON file that can be downloaded blank, saved from a draft or exported from an added car.

**How.**

- **Card to recipe.** `lca_core/vehicles/drafts.py` turns a card into a recipe entry like a curated car's, plus value records and new source records:
  - The kind of each document sets its provenance class. New sources start as PENDING_APPROVAL.
  - Units are converted with a recorded scale (PS, hp, cc).
  - Tyres, fluids, gearbox or driveline, a hybrid's power electronics and its battery mass come from the assumptions register.
  - Without a real-world figure, the claimed figure is divided by the curated cars' claimed-to-real ratio and flagged ASSUMPTION.
  - Problems come back as `{step, field, message}` in plain words.
- **Storage.** Added cars are stored in the `user_vehicles` table, with ADD_VEHICLE, ADD_SOURCE and ARCHIVE_VEHICLE in the audit log.
- **The model.** `lca_core/vehicles` takes added cars as an `extra` layer: canonical JSON, which doubles as the cache key. `fleet(extra)` is the curated cars followed by the added ones. Values are looked up first in the register, then in an overlay of the added cars' values. Each added car draws its Monte Carlo inputs from its own random stream, seeded by the run seed and its id, so the curated cars' draws, results and caches are untouched. `preview()` computes a car's result as if it were added, without storing it.
- **API.**
  - `GET /api/v1/vehicles/card-template` returns what a card asks for.
  - `POST /api/v1/vehicles/check` checks a card and previews it, storing nothing.
  - `POST /api/v1/vehicles` adds a car and `POST /api/v1/vehicles/{id}/archive` removes one. Both are edits, protected like the other edits.
  - `GET /api/v1/vehicles/{id}/card` exports a card.
  - Contracts: `VehicleCardTemplate`, `VehicleCardCheck`, `VehicleCardExport`. Car payloads gain `origin` and `added`.
- **UI.**
  - `modules/cars/AddCarDialog.tsx` and `carCard.ts` hold the form state and the client checks. `carCard.ts` uses the field names the API uses, so both sets of problems show beside the same field.
  - The check step draws where the car lands among the others on a dot strip, then its phase split, recyclability and body share.
  - `AddedCar.tsx` shows an added car's pending sources, downloads its card and removes it, after a confirmation.

**Tests.**

- `tests/unit/test_vehicle_cards.py` (15 tests): a card for every powertrain builds a car the model accepts; generic parts and unit conversions; mean and range of real-world figures; the peer-ratio rule; problems by step and field; name, id and range guards; citing a register source; that adding a car never changes a curated car's result, including its Monte Carlo statistics; and that the web fixture matches the template.
- `tests/integration/test_added_cars.py` (3 tests): checking stores nothing; an added car joins the catalogue, comparison, detail and network and can be exported, removed and added again; read-only mode and the bearer token apply.
- `modules/cars/carCard.test.ts` (9 web tests).
- Browser test `test_adding_a_car_checks_it_shows_where_it_lands_and_can_be_removed`. The accessibility sweep includes the dialog.

## 5. Workbench interface

**Design system (agents.md §7.3, ADR-0012 and ADR-0013).** One token layer (`apps/web/src/styles/tokens.css`) defines type (Fira Sans for every word, Bitter for figures, a Devanagari subset for the wordmark), spacing, radii by hierarchy, motion and colour roles for the Paper and Night themes: a calm green-grey page, white cards with a hairline and 14 px radius, shadows only on floating layers, and harit green (`#1D6A4A`) for actions. Provenance colours are "dyes" paired with textures (solid, hatched, dotted, cross-hatched) and codes; statuses are inspection stamps (glyph, border style, word). Contrast, including the network link colour, is unit-tested.

**Shell.** A light sidebar groups the eight sections in the agents.md §7.1 order (Study: Overview, Studies; Data: Inventory, Provenance; Analysis: Scenarios, Results, Validation; Report: Methodology & Export), plus Cars in the Analysis group (ADR-0014), with icons and number-key shortcuts 1–9, and puts "New study" at the top. The one-row top bar holds the study and scenario switchers, search (Ctrl K) and theme; under it, context chips keep product system, functional unit, boundary, geography, grid edition and method/version visible on every page. A status strip shows API state, run ID, input hash, engine and data-register versions.

**Graphical feedback.** The Overview leads with the headline result, the Monte Carlo histogram (middle 90 % shaded, median, deterministic total) and the provenance strip, then the compact supply-chain network, the largest contributions, validation as a grid of check tiles, and the scenario outlook as a dumbbell against the baseline. Inventory opens on the full network (the exchange table is the second tab). Provenance class cards carry a share meter in the class's dye; saving a scenario answers with a before/after dumbbell; imports show a valid-rows bar with the first problems.

**Shared primitives** (`apps/web/src/components/`, exported from `index.ts`): `AppShell` (grouped navigation), `PageHeader`, `Panel`, `KpiTile`, `DataTable` (search, sort, pagination, units, null explanations, CSV export, keyboard row drill-down), `FilterBar` (active-filter chips), `SourceBadge`, `ProvenanceBadge`, `StatusLabel`, `ChartFrame`, `EmptyState`, `ErrorState`, `Skeleton`, `Notice`, `DetailDrawer`, `ConfirmDialog` and `Dialog` (native `<dialog>`), `Stepper`, `Dropzone`, `Icon`, toasts, form controls and chart primitives (`BarList`, `ShareBar`, `Diverging`, `RangePlot`, `Waterfall`, `Histogram`, `TrendLine`, `Heatmap`, `Dumbbell`). Living examples with typical, empty, loading and error states are at `#/components`.

**Feature modules** (`apps/web/src/modules/`): overview, study (list, tabbed study panel, wizard), inventory (network and table tabs, import and manual-entry dialogs), network, provenance, scenarios, results, validation, cars, methodology, plus `common/` for domain vocabulary shared by modules (import check, distribution strip, interval strip). Modules import primitives; primitives never import modules.

**Global state.** `app/router.ts` makes the hash URL the single source of truth for page, study, scenario, shared filters, tabs, open dialogs (`new=1`, `panel=import|add`, and `add=1` on Cars) and the open drawer. `app/workbench.tsx` derives the study context and shares the deterministic run, Monte Carlo run and validation across pages; `services/query.ts` deduplicates requests and invalidates after edits.

**States and motion.** Every query-backed panel handles loading, empty, error and (for Monte Carlo) stale states. The network's particle flow is the only continuous animation: it has a pause button (WCAG 2.2.2) and stops under `prefers-reduced-motion`, as do the short draw-in and bar-grow transitions.

## 6. Non-functional requirements

| Area | Implementation |
|---|---|
| Reproducibility | Input hash per run; seed, run count and sampler recorded; same inputs return the same snapshot; `reproduce.py` in exports. |
| Traceability | Every value has a source locator; every contribution drills to exchange, factor component and source. |
| Modularity | Domain, API, adapter and runner behind versioned contracts; front-end primitives separate from feature modules. |
| Performance | Vectorised Monte Carlo (10,000 runs in well under a second locally); budgets tested for 1,000 exchanges and repeated API reads. |
| Reliability | Copy-on-write versions, append-only triggers, failed imports never promoted, explicit error envelopes. |
| Accessibility | Keyboard operation, skip link, labelled controls, tables behind every chart, no colour-only status, tested contrast, reduced motion respected. |
| Security | CSP without inline scripts or CDNs, security headers, upload size limit, read-only and token modes, no credentials in the repository (tested). |
| Portability | No proprietary AI or chart service; container, Vercel and Netlify paths. |
| Auditability | Audit log for creates, versions, imports, exports and notes. |

## 7. Bloomberg patterns adopted and dropped

Adopted from `bloomberg-terminal.md` as patterns only (agents.md §3.1): entity lookup (Ctrl K), derived metrics with definitions, versioned "economic indicator" adapted to CEA grid factors with a trend chart, interactive charting, multi-entity comparison only when comparable, heatmaps (pedigree), annotations and templates, export, back-testing adapted to benchmark reproduction, visible failure alerts for imports and validation, scenario and stress testing, factor-risk adapted to sensitivity, a study workspace, saved studies and templates, notes, Excel export, a documented API, in-product methodology help, and LCA-based sustainability information only. Function-key navigation is adapted as number keys 1–9 and a persistent status strip.

Dropped (agents.md §3.2): market data, trading, portfolios, news feeds, charger maps, fleet monitoring and generic chatbots. The visual identity is original (no orange-on-black).

## 8. Delivery: container, CI, deployment, release

- `Dockerfile`: Node 22 stage (`npm ci`, type-check, unit tests, build) and Python 3.13 slim runtime (pinned `requirements.txt`, non-root user, `/data` volume, healthcheck, uvicorn). `docker-compose.yml` for one-command runs (works with podman-compose).
- `.github/workflows/ci.yml`: Python suite and reference-data drift check, web type-check/tests/build, Playwright journeys with Chromium, container build and smoke test.
- `.github/workflows/release.yml`: on tag `v*`, build and push `ghcr.io/<owner>/haritvahan:<version>` and `:latest`, smoke-test the pushed image, attach `haritvahan-<version>-image.tar.gz` (`docker save`, loadable by Docker and Podman), a source zip and `SHA256SUMS` to the GitHub Release.
- `vercel.json` + `api/index.py`: static workbench from `apps/web/dist`, ASGI API as a Python function (Mumbai, Python 3.13) with SQLite in `/tmp`, stable IDs for seeded data so every serverless copy agrees, synchronous Monte Carlo, and read-only by default.
- `netlify.toml` + `apps/web/scripts/netlify-redirects.mjs`: static workbench with `/api/*` proxied to `HV_API_ORIGIN`.
- `apps/web/package-lock.json` is derived from a known-good lockfile (`scripts/make_web_lockfile.py`) so `npm ci` reproduces the exact toolchain.

## 9. Tests

| Command | Covers |
|---|---|
| `HV_NO_AUTOAPP=1 python3 -m pytest -q tests` | unit, contract, integration, regression, security/licence, performance (212 tests: 29 for the supply-chain network, 35 for the cars module, 18 for adding cars, 8 for the Indian data and the Made-in-India pathway, 3 for serverless copies agreeing on IDs) |
| `HV_E2E=1 python3 -m pytest -q tests/e2e` | 20 browser tests: overview priorities (with the emission-factor-origin line), journeys A–E (journey A through the wizard), the Made-in-India sourcing choice, blocked comparison, drill-down, shared filters, Monte Carlo, export, command palette, supply-chain network (flow, pause, drill-down, keyboard, table view, domestic cells, filter dimming), wizard file check, failed import, synthetic labels, themes, accessibility basics (Cars tabs included), keyboard, layouts at 1920/1280/390 px, the Cars section (compare, grid switch, payback, component network, recyclability, sources), and adding a car (missing fields, provenance by kind of source, the check, a dropped card, a duplicate, removal) |
| `cd apps/web && npm run typecheck && npm test` | strict TypeScript; 32 tests: formatting, scales, provenance vocabulary, routing, CSV, network layout (columns, grouping, link widths, shrink floor, highlight paths, hover-card placement), label fitting, the cars helpers (settings, grouping, default comparison car, payback wording, heat-map steps, computed findings) and car cards (reading typed numbers, figures per powertrain, card round trip, switching powertrain, source labels, missing fields by step, card files, a dropped card keeping its maker and sales figure) |

The mandatory scientific tests in agents.md §8.2 map to: units (`test_units.py`), functional-unit block (`test_validation.py`, e2e), boundary and EOL (`test_engine.py`), provenance completeness and originals (`test_models.py`, `test_importer_and_versioning.py`), Monte Carlo reproducibility (`test_montecarlo.py`), grid direction both ways (`test_engine.py`, `GRID_DIRECTION`), mass balance (`test_validation.py`), benchmark matching (`test_validation.py`), share reconciliation (`test_engine.py`), missing values not zero (`test_engine.py`), ingestion safety (integration), exports match (`test_export_reconciliation.py`).

## 10. Known gaps and next steps

1. Indian primary data: an Indian pack teardown bill of materials and metered cell-plant energy would make the first exchanges Indian Primary; product footprints from Indian graphite, electrolyte and foil makers would complete the Made-in-India pathway (Provenance → Proxy replacement plan).
2. Pack-assembly electricity (X20) needs a metered value from an Indian assembler.
3. The powertrain inventory is synthetic; a sourced motor, controller and charger bill of materials is next.
4. Rail freight needs a traceable Indian factor.
5. Brightway/openLCA adapter and licensed background data, more impact categories, document full-text search and citation-grounded summaries, user roles.
6. Cars: teardown or manufacturer mass data in place of templates, maker-specific assembly energy, battery replacement and degradation, and a state-level grid choice for charging.
7. Added cars: a review step that approves an added car's pending sources and promotes it into the curated list from the interface (today the export is copied into the reference data by hand).
