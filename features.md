# HaritVahan — Essential Product Features

**Product:** India-adjusted Battery & Electric Powertrain LCA Workbench  
**Audience:** LCA researchers, engineering teams, reviewers, and Green Auto India challenge evaluators  
**Purpose:** Define the smallest complete implementation that demonstrates an auditable LCA workflow, not a broad EV-market intelligence terminal.

> **Product promise:** For a clearly defined battery-pack or electric-powertrain system, HaritVahan lets a user inspect the inventory, see where each input came from, adapt defensible parameters to Indian conditions, calculate GWP100 emissions, compare scenarios, quantify uncertainty, validate plausibility, and export the evidence behind the result.

---

## 1. Product scope

### 1.1 In scope

The MVP is a modular application containing:

- Study and product-system setup.
- Battery-pack and electric-powertrain inventory.
- Source register and CSV/JSON import.
- Indian Primary / Indian Adapted / Global Proxy provenance tagging.
- Pedigree matrix and uncertainty metadata.
- India electricity, cell-origin, chemistry, freight, and separately labelled EOL scenarios.
- Deterministic GWP100 calculation using IPCC AR6 factors.
- Monte Carlo uncertainty analysis with reproducible settings.
- Contribution, provenance, scenario, uncertainty, and sensitivity visualisations.
- Validation checks and benchmark/plausibility reporting.
- Evidence drill-down and reproducible export.

### 1.2 Out of scope for the MVP

Do not implement a general vehicle-registration terminal, live charger availability map, charger utilisation/telemetry, route planner, EV fleet operations dashboard, investor/financial terminal, stock data, trading, company financials, generic news feed, social network, or autonomous AI analyst. These are not necessary to demonstrate the proposed LCA method.

### 1.3 Challenge-criteria alignment

The feature priorities should support the challenge criteria stated in the submission (page 6):

| Criterion | Weight | Features that demonstrate it |
|---|---:|---|
| Technical robustness | 25% | Deterministic engine, unit/mass checks, reproducible Monte Carlo, regression tests, benchmark reproduction. |
| Data quality and integration | 20% | Source register, import pipeline, immutable raw records, provenance classes, pedigree metadata, unit normalisation. |
| Relevance and usability | 20% | India-specific scenarios, clear functional units/boundaries, study workspace, contribution drill-down, understandable dashboard. |
| Innovation | 15% | Blended LCI with explicit provenance, uncertainty propagation, cell-origin/electricity/freight adaptation, scenario comparison. |
| Scalability | 10% | Modular schemas/adapters, reusable product-system model, documented data onboarding. |
| Presentation | 10% | Reproducible case study, readable charts, methodology report, evidence-backed export. |

### 1.4 Product-system types and functional units

The schema must support both product-system types, but the application must preserve their distinct functional units. These choices follow the abstract's scope and functional-unit table on page 2; the inventory/provenance flow on page 3; and its electricity, uncertainty, validation, and data-strategy sections on pages 4–5.

| Product system | MVP representation | Functional unit | Comparison rule |
|---|---|---|---|
| Li-ion battery pack | Representative e-2W/e-3W pack with documented BoM; LFP and NMC variants only where inputs exist | 1 kWh nominal pack energy | Compare pack studies only when unit, boundary, method, geography, and assumptions are compatible. |
| Electric powertrain | One representative e-2W/e-3W powertrain; define motor, controller, charger, and DC-DC converter scope | One representative powertrain; optionally a separately reported per-kg value when mass is known | Do not compare directly with a pack result. |

An optional lifetime-throughput normalisation can be added only when the lifetime energy, duty cycle, and use assumptions are supported and disclosed. It must not replace the declared baseline functional unit.

---

## 2. Essential user journeys

### Journey A — Create and run a study

1. User creates a study with title, description, geography, reference year, and selected method.
2. User selects battery pack or powertrain.
3. User defines the functional unit and system boundary.
4. User creates/imports inventory exchanges and links sources.
5. User chooses the baseline scenario.
6. User runs deterministic calculation.
7. User inspects total GHG, contribution breakdown, and provenance mix.
8. User saves the versioned result.

**Acceptance:** The result can be reproduced from the saved study inputs, scenario, method version, and calculation version.

### Journey B — Adapt the model for India

1. User selects a CEA grid-factor edition/FY.
2. User reviews generation-side factor, units, delivery-loss adjustment, and omitted gas/upstream treatment.
3. User selects/imports versus domestic cell-origin assumptions.
4. User sets freight mode and distance with source/assumption labels.
5. User selects chemistry and, where supported, recycled-content assumptions.
6. User saves the scenario and reruns the calculation.
7. User sees which contributions changed and by how much.

**Acceptance:** A scenario comparison shows only the variables that changed and gives a traceable explanation of the result delta.

### Journey C — Inspect data quality and provenance

1. User opens an inventory exchange or result contribution.
2. User sees original value/unit, canonical value/unit, source, version/year, geography, access date, and licence status.
3. User sees the provenance class and any India adaptation method.
4. User sees pedigree scores and uncertainty specification or reason it is not quantified.
5. User can navigate to the source record/document.

**Acceptance:** No important contribution is a provenance black box.

### Journey D — Run uncertainty and sensitivity

1. User checks the uncertainty distributions and pedigree-derived parameters.
2. User selects Monte Carlo run count and fixed seed (default: 10,000 runs with a recorded seed).
3. User runs the simulation.
4. User sees median, 5th–95th percentile, and sensitivity drivers.
5. User compares uncertainty within one scenario separately from the differences between scenarios.

**Acceptance:** Identical input, method, run count, and seed reproduce the same result within the documented numerical tolerance.

### Journey E — Validate and export

1. User opens validation results.
2. User reviews unit/mass checks, grid-factor direction tests, benchmark alignment, and plausibility corridors.
3. User resolves or documents warnings.
4. User exports methodology, inventory, sources, assumptions, deterministic result, uncertainty result, and charts.

**Acceptance:** An evaluator can independently reconstruct the headline result from the exported package and its documented inputs.

---

## 3. P0 — Mandatory features

P0 is the release-blocking feature set. A prototype is not functionally complete without all P0 items or a clearly documented, review-approved limitation where an external data licence/source is unavailable.

### P0.1 Study workspace and versioning

**Behaviour**

- Create, open, duplicate, save, and archive studies.
- Each study stores product system, functional unit, boundary, geography, reference year, impact method/version, scenario set, inventory version, and status.
- Save calculation runs as immutable snapshots with timestamp, code/calculation version, and input hash.
- Allow the user to compare saved versions of the same study.

**Acceptance criteria**

- Reopening a saved study restores its selected scope and assumptions.
- A changed inventory or scenario creates a new calculation version; it does not overwrite the prior result.
- A result always identifies the exact study, inventory, scenario, and method versions used.

### P0.2 Product-system and boundary configuration

**Behaviour**

- Support battery-pack and electric-powertrain product-system types.
- Store the functional unit explicitly.
- Model the cradle-to-gate process stages: raw-material extraction, material processing, cell/component manufacturing, pack/powertrain assembly, and inbound logistics to the stated factory gate.
- Keep use phase, maintenance, and EOL outside the core baseline.
- Allow EOL as a separate extension with independent totals and an explicit allocation/recycling convention.

**Acceptance criteria**

- Battery-pack baseline is reported per 1 kWh nominal pack energy.
- Powertrain baseline is per representative powertrain and optionally per kg where mass is supplied.
- The UI blocks direct battery-pack vs powertrain comparison and explains the functional-unit mismatch.
- EOL credits cannot silently alter the core cradle-to-gate result.

### P0.3 Bill of materials and process inventory

**Behaviour**

- Represent materials, components, manufacturing processes, energy inputs, waste, and inbound freight as structured exchanges.
- Allow manual entry and CSV/JSON import.
- Capture quantity, unit, process stage, geography, reference year, and source.
- Keep original source values and units alongside canonical converted values.
- Permit documented exclusions, including the abstract's approximate 1% mass/GHG cut-off where evidence supports it.

**Acceptance criteria**

- The inventory table supports search, sort, filter, unit display, and row-level evidence links.
- Invalid units, negative quantities where not allowed, missing units, and duplicate identifiers are caught.
- Every exclusion has a reason and is visible in the methodology/export.
- Mass-balance checks report discrepancies rather than silently adjusting quantities.

### P0.4 Source registry and data ingestion

**Behaviour**

- Store source publisher, title, URL/document, source type, access method, licence/terms, allowed use, attribution, publication date, observation period, retrieval date, version, geography, units, and limitations.
- Ingest approved CSV/JSON and record metadata for PDF/research sources.
- Keep raw source snapshots immutable; standardise into canonical records through repeatable mappings.
- Detect missing columns, malformed rows, schema changes, partial files, and failed imports.

**Acceptance criteria**

- A source can be traced from raw record to canonical exchange and final contribution.
- Failed or partial ingestion is visible and does not silently replace a last known good snapshot.
- Licensed datasets are not included in source exports unless the licence permits redistribution.
- A public URL is not treated as proof of public API access or redistribution rights.

### P0.5 Provenance classification

**Behaviour**

Every inventory exchange must have one of these classes:

- `INDIAN_PRIMARY`
- `INDIAN_ADAPTED`
- `GLOBAL_PROXY`

Each class must show a definition/help explanation.

**Additional fields**

For Indian Adapted data, store original global/secondary value, India-specific parameter(s), adaptation equation/method, and evidence. For Global Proxy data, store why an India-specific replacement is unavailable and what future data would replace it.

**Acceptance criteria**

- No exchange is silently assigned Indian Primary by default.
- An exchange cannot be marked Indian Adapted without an adaptation note and reference.
- Provenance contribution shares are displayed for the result using a documented weighting method; row counts are not an acceptable substitute.
- The report clearly says the database is a blended framework if any Global Proxy or Indian Adapted inputs remain.

### P0.6 Pedigree matrix and uncertainty inputs

**Behaviour**

Store scores for:

1. Reliability.
2. Completeness.
3. Temporal representativeness.
4. Geographical representativeness.
5. Technological representativeness.

Map these scores to uncertainty parameters using a versioned, documented pedigree matrix. Use lognormal spreads where justified. Where evidence does not support a distribution, allow an explicitly justified low/base/high, uniform, or triangular range.

**Acceptance criteria**

- Every uncertainty parameter shows its distribution, parameters, source, and pedigree mapping.
- Inputs without an evidence-backed distribution are not assigned an invented one.
- Users can see data uncertainty within the current scenario separately from the spread between named scenarios.

### P0.7 India electricity model

**Behaviour**

Provide versioned CEA electricity-factor choices from the abstract:

| Label | CEA database edition | Financial year | Reported generation-side factor |
|---|---|---|---:|
| Base | v22.0 | FY 2025–26 | 0.675 tCO2/MWh |
| Sensitivity | v21.0 | FY 2024–25 | 0.710 tCO2/MWh |
| Sensitivity | v20.0 | FY 2023–24 | 0.727 tCO2/MWh |

- Preserve the source unit and explicitly test conversions.
- Identify these as generation-side CO2 factors.
- Implement a documented transmission/distribution-loss adjustment to delivered electricity using a sourced loss parameter.
- Add CH4/N2O and upstream fuel-chain emissions only through traceable LCI inputs, with double-counting protection.
- Allow a user-defined renewable/captive low-carbon site scenario only when labelled as an assumption and supported by evidence or a user-provided input.

**Acceptance criteria**

- UI shows CEA edition, FY, original factor/unit, converted factor/unit, loss assumption, omitted/included gas treatment, and source link.
- A test proves lower electricity factor cannot increase the electricity-related GHG contribution when all other inputs are fixed.
- A test proves the factor is not multiplied/divided by 1,000 incorrectly during unit conversion.
- An approximate conservative value mentioned in the abstract is not shipped as an official factor unless verified against the CEA workbook.

### P0.8 Cell-origin, chemistry, and freight scenarios

**Behaviour**

- Cell origin: imported (with region and freight assumptions) vs domestic manufacturing where data exists.
- Chemistry: LFP and NMC/NMC811 where comparable inputs exist.
- Freight: road/rail/sea/other applicable mode, distance, load/tonne-km assumptions, and emission-factor source.
- Recycled content can be modelled as an explicit inventory scenario where supported. EOL processing remains a separate extension.

**Acceptance criteria**

- Each scenario records source, year, geography, assumption owner, and confidence.
- The application distinguishes domestic pack assembly from domestic cell manufacture.
- Assumed distances are labelled as assumptions, not measured values.
- Chemistry comparison is blocked or marked incomplete when inventory boundaries are not comparable.

### P0.9 Deterministic LCA calculation engine

**Behaviour**

Implement the documented calculation relationship:

\[
GHG_s = \sum_i A_{i,s} \times EF_{i,s}
\]

where `A` is the quantity of exchange `i` in scenario `s` and `EF` is its applicable LCI/characterisation factor. Record the IPCC AR6 GWP100 method/version and units. Retain contribution-level output by process, material, energy, freight, and provenance class.

- Calculation engine must be independent of UI code.
- Use an adapter to connect Brightway/openLCA or another chosen matrix solver.
- Support a transparent calculation path for the prototype if a full engine integration is unavailable, but label the implementation and method accurately.

**Acceptance criteria**

- Same saved inputs and versions produce the same deterministic result.
- Every contribution sums to the headline total within the stated numerical tolerance.
- Missing factors or unit mismatches generate explicit errors/warnings, never zero emissions by default.
- The engine returns its calculation version and method metadata.

### P0.10 Contribution analysis and dashboard

**Required views**

- Headline GHG result with functional unit and boundary.
- Process-stage contribution breakdown.
- Material/component contribution breakdown.
- Electricity and freight contributions.
- Scenario comparison with absolute and percentage deltas.
- Provenance contribution share.
- Validation status and key warnings.

**Acceptance criteria**

- Every chart shows units, scenario, boundary, and data/method context.
- Selecting a bar/row opens the underlying exchanges and sources.
- Contributions reconcile to the headline result.
- A chart never implies that a proxy or synthetic value is measured data.

### P0.11 Monte Carlo uncertainty and sensitivity

**Behaviour**

- Default to 10,000 Monte Carlo runs with a fixed, recorded seed for reproducibility.
- Use the input distributions from P0.6.
- Report median and 5th–95th percentile.
- Rank the inputs that explain variance using rank correlation or the agreed documented method.
- Save run count, seed, method version, and input hash.

**Acceptance criteria**

- Identical seed/settings/inputs reproduce the output within numerical tolerance.
- The distribution plot and interval are labelled as uncertainty within one scenario.
- Scenario differences are displayed separately and are not merged into a single Monte Carlo interval.
- Sensitivity drivers link back to input exchanges and source records.

### P0.12 Validation and benchmark view

**Required automated checks**

- Unit and dimensional consistency.
- BoM mass balance where appropriate.
- Non-negative/valid quantity checks.
- Benchmark reproduction with matched scope and functional unit.
- Plausibility corridor check.
- Grid-factor direction-of-change test.
- Scenario monotonicity/sensitivity checks where physically expected.
- Regression check for known study fixtures.

**Preliminary plausibility corridors in the abstract**

Treat these as secondary-source smoke checks, not truth or calibration targets:

| Reference | Approximate range/value | Use |
|---|---:|---|
| LFP cell-level GHG | 31–71 kgCO2e/kWh | Literature plausibility corridor only |
| NMC811 cell-level GHG | 59–115 kgCO2e/kWh | Literature plausibility corridor only |
| Europe location example | ~57 kgCO2e/kWh | Secondary location comparison |
| US/South Korea location example | ~67 kgCO2e/kWh | Secondary location comparison |
| China location example | ~90–96 kgCO2e/kWh | Secondary location comparison |

Replace the secondary compilation with systematically reviewed primary literature before making strong comparative claims. Do not compare a cell-only value to a pack-level total without explaining the boundary difference.

**Acceptance criteria**

- Each validation check reports pass/warn/fail, details, and affected inputs.
- A benchmark comparison records the source, chemistry, geography, functional unit, boundary, year, and method.
- Out-of-corridor results trigger investigation; the system does not automatically alter inputs to force a match.

### P0.13 Evidence drill-down and report export

**Behaviour**

- Drill down from headline → contribution → exchange → source and method.
- Export study definition, product system, functional unit, boundary, inventory, scenarios, provenance, sources, calculation version, deterministic result, uncertainty settings/results, validation checks, and limitations.
- Support CSV/JSON for structured data and a readable PDF/HTML report if the current stack supports it.

**Acceptance criteria**

- Exported totals and units match the saved result snapshot.
- Each input row carries enough metadata to locate its source.
- The report identifies missing inputs, proxies, assumptions, excluded flows, and licence limits.
- Exports clearly label synthetic/demo records.

---

## 4. P1 — Strongly recommended after P0

These features improve the quality of the analyst workbench but must not delay a complete P0 case study.

| Feature | Description | Release condition |
|---|---|---|
| Literature/source document search | Search approved LCA studies, technical reports, policy documents, and source notes | Only with source metadata, citations, and rights review |
| Citation-grounded AI summarisation | Summarise a selected document or explain a result using cited evidence | AI can only retrieve/describe; deterministic engine remains authoritative |
| Saved scenario templates | Store common CEA edition/cell-origin/freight combinations | Scenario schema and versioning are stable |
| Advanced visual comparison | Sankey/process flow, uncertainty density, pedigree heatmap, tornado plot | Chart has a defined analytical purpose and reconciles to result data |
| Reviewer annotations | Attach comments and issue status to a study/result | Audit history is preserved |
| Excel-friendly workbook export | Multiple sheets for inventory, source register, scenario, results, uncertainty, validation | CSV/JSON exports already pass regression tests |
| More product variants | Additional pack sizes, chemistries, motor/controller configurations | Traceable input data and comparable functional unit exist |
| More impact categories | Additional categories beyond GWP100 | Inventory coverage and characterisation factors are adequate |
| Advanced access control | Team roles, reviewer/editor permissions | Multi-user deployment is required |

---

## 5. P2 — Explicitly deferred

These are possible future directions but are not needed for the challenge prototype:

- Broader EV infrastructure intelligence: registrations, charger locations, charger status, connector compatibility, sessions, utilisation, uptime, route coverage, and fleet deployment.
- Commercial market intelligence: manufacturer financials, investments, market share, pricing feeds, tenders/news aggregation, and company profiles.
- Live source monitoring and automated external connector orchestration.
- Real-time facility telemetry or supplier ERP integration.
- Full cradle-to-grave vehicle LCA including lifetime use phase, maintenance, battery replacement, and end-of-life.
- ICE/hybrid/BEV comparative consumer TCO or avoided-emissions calculator.
- Forecasting, optimisation, and AI-generated recommendations.
- Multi-tenant SaaS, mobile application, public developer API, and enterprise integrations.

P2 work requires a new scope decision, data/licence review, and methodology approval.

---

## 6. Core data objects

The exact field names can be refined in the shared schema, but the following conceptual records are required.

### 6.1 Study

- Study ID and title.
- Owner/team and created/updated timestamps.
- Product-system type.
- Functional unit and reference flow.
- Geography and reference year.
- Boundary and included/excluded stage list.
- Impact method and version.
- Current inventory/scenario/calculation version.

### 6.2 Product system

- Product-system ID and type (`BATTERY_PACK` or `ELECTRIC_POWERTRAIN`).
- Component list and quantities.
- Chemistry where applicable.
- Pack nominal capacity or powertrain configuration.
- Product mass where known.
- Factory-gate location/geography and process route.
- Functional-unit definition.

### 6.3 Inventory exchange

- Exchange ID, process/stage, flow/material/component.
- Quantity, original unit/value, canonical unit/value.
- Geography, year, technology, and reference flow.
- Source ID and source version.
- Provenance class and adaptation method.
- Pedigree scores and uncertainty distribution.
- Licence/limitations note.

### 6.4 Source record

- Source ID, publisher, title, URL/document reference.
- Source type and access method.
- Licence/terms, attribution, redistribution conditions.
- Publication date, observation period, retrieval date, version.
- Geography, technology, units, known gaps, and limitations.
- Raw artifact reference and content checksum where applicable.

### 6.5 Scenario

- Scenario ID/name, parent study, description.
- CEA edition/FY and electricity assumptions.
- Cell-origin assumptions.
- Chemistry selection.
- Freight mode/distance/factor.
- Recycled content and EOL extension settings.
- Parameter overrides, source IDs, confidence notes.

### 6.6 Calculation run

- Run ID, study/inventory/scenario versions.
- Engine/calculation version and impact-method version.
- Deterministic result and contribution table.
- Monte Carlo run count/seed, quantiles, sensitivity metrics.
- Validation status and warnings.
- Created timestamp and content hash.

---

## 7. Key screens

### 7.1 Overview

Show the result before the decoration:

- Product system and functional unit.
- Cradle-to-gate boundary.
- GWP100 result and unit.
- Scenario name and CEA factor edition/FY.
- Median and 5th–95th percentile (when Monte Carlo has run).
- Provenance contribution split.
- Top contributing processes/materials.
- Validation status and missing-data warnings.

### 7.2 Inventory explorer

A dense, spreadsheet-like table with process stage, flow, quantity, unit, geography, year, source, provenance class, uncertainty, and validation status. Row selection opens a detail pane.

### 7.3 Provenance explorer

Show source metadata and pedigree dimensions. Include a matrix visualisation for reliability, completeness, temporal, geographical, and technological scores. Explain why Global Proxy data is used and what evidence would replace it.

### 7.4 Scenario builder

Group controls into:

- Electricity and CEA edition.
- Cell origin and manufacturing location.
- Chemistry.
- Freight mode and distance.
- Recycled content/EOL extension.

Show changed assumptions before the user runs the model. Do not let scenario settings mutate the baseline study silently.

### 7.5 Results explorer

Provide:

- Contribution by life-cycle stage.
- Contribution by component/material/process.
- Scenario comparison.
- Provenance contribution share.
- Monte Carlo distribution and interval.
- Sensitivity-driver/tornado or rank-correlation view.

Every chart must have a table or drill-down equivalent for exact values.

### 7.6 Validation and methodology

Show boundary diagram, cut-off choices, data gaps, source licences, benchmark references, validation messages, method version, and assumptions. Warnings must be visible in any report export.

---

## 8. Data strategy and source handling

Use the source plan in the abstract as the starting point; verify current access and licensing before implementation.

| Data domain | Initial source strategy | Handling rule |
|---|---|---|
| Electricity/grid factor | CEA CO2 Baseline Database v20–v22 | Store edition/FY, unit, generation-side boundary, adjustment, and source workbook. |
| Materials/processes | ecoinvent/openLCA Nexus where licence permits; open datasets and published studies as fallback | Do not redistribute restricted data. Record dataset/version/process ID and licence. |
| Indian battery LCA | Published ICCT, IIT Roorkee, IIT/other research, TERI, CSIR-NEERI and peer-reviewed studies | Reconcile years, chemistries, system boundaries, and functional units before combining. |
| Bill of materials | Published studies and open BatPaC-type models; supplier data only with permission | Record whether a value is measured, literature-derived, modelled, or synthetic. |
| Freight | Published Indian freight factors, mode shares, and stated distance assumptions | Keep mode, distance, load basis, and factor source explicit. |
| End of life | Battery Waste Management Rules 2022, official policy, and peer-reviewed recycling literature | Treat as a separate extension, with explicit recovery/allocation conventions and uncertainty. |
| Test fixtures | Synthetic records designed for unit/integration tests | Label `SYNTHETIC`; never present as observed India data. |

### 8.1 Data availability fallback

If a licence or source is delayed:

1. Keep the source connector/interface in place but mark the source unavailable or pending approval.
2. Use only a permitted published/open fallback.
3. Label the fallback using the correct provenance class.
4. Show the resulting limitation and share of result resting on proxy data.
5. Do not scrape around access controls, reuse restricted exports, or fabricate supplier data.

---

## 9. Calculation, uncertainty, and reporting rules

### 9.1 Deterministic result

For scenario `s`:

\[
GHG_s = \sum_i A_{i,s} \times EF_{i,s}
\]

- Use consistent units and reference flows.
- Record the factor source and version for every exchange.
- Record the GWP100/IPCC AR6 method/version.
- Keep gas-specific inventory and characterisation factors traceable.
- Make corrections and omitted processes visible; prevent double counting.

### 9.2 Electricity accounting

The CEA factors in the abstract represent CO2 on a generation-side basis. To use them for delivered electricity in manufacturing:

- Apply a sourced transmission/distribution loss adjustment with a documented formula and denominator convention.
- Add CH4/N2O and upstream fuel-chain emissions only where traceable LCI factors are available.
- Clearly mark which elements are included or omitted.
- Do not represent the generation-side factor as a live marginal grid factor.
- Do not assume every Indian state or factory has the same grid factor unless the chosen scenario explicitly says national-average.

### 9.3 Uncertainty result

- Default Monte Carlo: 10,000 runs, fixed seed, saved settings.
- Report median and P5/P95.
- Preserve the deterministic point result separately.
- Rank correlation identifies parameters driving variance.
- Do not confuse the spread caused by switching scenarios with the uncertainty distribution inside a selected scenario.

### 9.4 Provenance summary

A result should show the contribution share attributable to:

- Indian Primary.
- Indian Adapted.
- Global Proxy.

The calculation rule for shares must be documented and stable across the UI and exports. If credits or negative contributions exist, state how they are treated in the denominator so a share cannot be misread.

### 9.5 Benchmark interpretation

- First reproduce one published benchmark with matched scope and functional unit.
- Explain any deviation; do not tune unknown inputs solely to land inside a range.
- The abstract's preliminary LFP/NMC and location ranges are smoke-test corridors from secondary compilation, not universal targets.
- Do not compare cell-only data with pack-level output without an explicit boundary conversion/reconciliation.

---

## 10. Modular UI/design requirements

The design system must make it safe for different agents/providers to implement separate features at different times.

- Shared tokens define spacing, typography, semantic colours, borders, radii, layout breakpoints, and chart palettes.
- Shared components provide the application shell, panels, KPI tiles, filters, tables, badges, drawers, chart frames, and standard loading/empty/error states.
- Each feature owns its domain-specific screens, components, tests, and styles under its own module directory.
- Shared components have typed props and documented examples. Do not duplicate shared components inside feature modules.
- Feature-specific CSS must be scoped to its module; global CSS is only for reset, tokens, typography, and app layout.
- LCA calculations and unit conversions must remain in the domain/backend layer, not in React components or chart callbacks.
- One designated owner controls global tokens, navigation, shared state, and shared component contracts. Feature agents request changes through explicit work orders.

## 11. Non-functional requirements

| Area | Minimum requirement |
|---|---|
| Reproducibility | Saved inputs, calculation version, impact-method version, run count, and seed allow reruns. |
| Traceability | Every output drills down to inventory exchanges and source records. |
| Modularity | Frontend, API, domain model, LCA adapter, and uncertainty runner have versioned contracts. |
| Performance | Inventory tables and results remain usable with realistic study sizes; Monte Carlo runs show progress/status and can be executed server-side. |
| Reliability | Failed imports and calculations produce visible errors without corrupting saved results. |
| Accessibility | Keyboard operable controls, readable contrast, labelled charts/tables, no colour-only status. |
| Security | Validate uploaded files, protect secrets, restrict licensed source access, and use standard authentication for deployed environments. |
| Portability | No calculation or data import logic is trapped in a proprietary AI-agent provider or UI component. |
| Auditability | Changes to scope, sources, assumptions, and calculation versions are recorded. |

---

## 12. Test and release acceptance checklist

Every P0 feature needs automated tests and a manual verification record. A feature must not be marked done because it merely renders or compiles.

### 12.1 Minimum regression suite

- [ ] Unit conversions are dimensionally correct, including tCO2/MWh ↔ kgCO2/kWh.
- [ ] Invalid or unknown units fail explicitly.
- [ ] Battery-pack and powertrain functional units cannot be directly compared.
- [ ] Core cradle-to-gate excludes use, maintenance, and EOL by default.
- [ ] EOL extension is reported separately and does not silently apply a credit to the core result.
- [ ] Contribution totals sum to the headline result within tolerance.
- [ ] Missing factor/source does not become zero.
- [ ] Provenance class is mandatory or explicitly unresolved.
- [ ] Provenance contribution shares reconcile under the documented formula.
- [ ] Same seed/settings/inputs reproduce Monte Carlo output within tolerance.
- [ ] Monte Carlo output reports run count, seed, median, P5, and P95.
- [ ] Lower grid factor cannot increase electricity-related emissions with other inputs fixed.
- [ ] Mass-balance and duplicate-exchange checks report expected failures.
- [ ] Benchmark matching checks functional unit, chemistry, boundary, geography, and impact method.
- [ ] Failed/partial data imports do not overwrite the last good snapshot.
- [ ] Exported results, units, scenarios, and assumptions match the saved result snapshot.

### 12.2 UI verification

- [ ] Every P0 screen has loading, empty, error, and stale states where relevant.
- [ ] Study context (product system, functional unit, boundary, scenario) remains visible.
- [ ] Filters are shared across relevant panels.
- [ ] Every result chart has an exact-value/drill-down path.
- [ ] Synthetic, proxy, adapted, and primary values are distinguishable without relying on colour alone.
- [ ] Scenario compare is blocked for incompatible units/boundaries.
- [ ] Layout works at typical laptop and presentation-screen sizes.

### 12.3 Final demo readiness

- [ ] One battery-pack or powertrain case study is complete and reproducible.
- [ ] The second product-system family is represented in the schema or explicitly listed as next-step work; do not fake a complete second case study.
- [ ] CEA electricity assumptions and adjustments are visible.
- [ ] Cell origin, chemistry, and freight assumptions are visible.
- [ ] At least one benchmark has been attempted with scope alignment and a written gap explanation.
- [ ] The provenance mix and uncertainty interval appear in the main results view.
- [ ] The exported methodology package includes boundary, data sources, assumptions, exclusions, licence notes, and limitations.
- [ ] All P0 tests pass; any exception is explicitly documented and approved.

---

## 13. Recommended implementation order

1. Study/product-system/functional-unit contracts.
2. Inventory and source registry with raw/standardised separation.
3. Provenance classification and pedigree metadata.
4. Deterministic LCA calculation adapter and one baseline case.
5. India electricity, cell-origin, chemistry, and freight scenarios.
6. Contribution results and evidence drill-down.
7. Monte Carlo uncertainty and sensitivity.
8. Validation suite and benchmark comparison.
9. Workbench UI and reproducible exports.
10. P1 features only after a complete P0 workflow passes.

**The MVP is complete when one selected product system can be modelled from traceable inputs through India adaptation, deterministic GWP100 calculation, uncertainty, validation, and an evidence-backed export.**
