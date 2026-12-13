# HaritVahan — AI Agent Build Instructions

**Project:** Team HaritVahan — Challenge 2: Green Auto India  
**Primary product:** India-adjusted, auditable battery and electric-powertrain life-cycle assessment (LCA) workbench  
**Document role:** Build specification and coordination contract for AI coding agents from any provider.  
**Status:** Implementation instructions; this file and `features.md` are the working product specification.

> **Core instruction:** Build an evidence-led LCA workbench, not a general EV-market dashboard and not a Bloomberg clone. Borrow Bloomberg-style workflow qualities—fast discovery, dense but legible data views, comparison, scenario analysis, saved workspaces, and drill-down to evidence. Do not reproduce Bloomberg branding, visual assets, or proprietary command conventions.

---

## 1. Read these sources before changing code

1. `agents.md` — build boundaries, module ownership, architecture, and agent hand-off rules.
2. `features.md` — functional requirements and acceptance criteria. Treat its P0 requirements as the minimum shippable product.
3. `bloomberg-terminal.md` — design-pattern reference only. The feature-selection table in this file determines which Terminal capabilities are in scope.
4. `Team HaritVahan_round1_submission.pdf` — original proposal and methodology. Its scientific scope and terminology take precedence over generic product ideas.

### 1.1 Source-of-truth order

When documents appear to conflict, follow this order:

1. The submitted HaritVahan abstract for scientific scope, methodology, assumptions, and declared limitations.
2. `features.md` for the implementation-level interpretation of that scope.
3. `agents.md` for engineering architecture and delivery rules.
4. `bloomberg-terminal.md` for optional interface and workflow inspiration only.
5. An agent's own assumptions or general knowledge — never use these to silently change the project methodology.

Do not invent missing data, claim that proxy data is Indian primary data, or silently resolve methodological disagreements. Record an open question in `docs/decisions/` and expose the unresolved limitation in the UI.

### 1.2 What the submitted abstract commits to

The system is a **modular, auditable India-adjusted LCA database, calculation engine, uncertainty workflow, and dashboard**. Its defining characteristics are:

- A narrowly declared product system and functional unit.
- A cradle-to-gate core boundary covering extraction, materials, cell/component manufacture, pack or powertrain assembly, and inbound logistics to the stated factory gate.
- Use phase, maintenance, and end-of-life (EOL) outside the core result. EOL may be shown as a separately labelled extension scenario.
- GWP100 using IPCC AR6 characterisation factors; other impact categories only where the inventory supports them.
- Inputs classified as **Indian Primary**, **Indian Adapted**, or **Global Proxy**.
- A source/provenance record and a pedigree matrix covering reliability, completeness, temporal, geographical, and technological representativeness.
- India-specific electricity, cell-origin, freight, chemistry, and recycling scenarios where defensible inputs exist.
- Uncertainty ranges and Monte Carlo analysis (the abstract specifies 10,000 runs and a fixed seed for reproducibility).
- Transparent contribution analysis, validation against published benchmarks, and clear reporting of limitations.

The abstract explicitly says the result is a **blended framework**, not a wholly Indian-primary database. Do not label a modelled result as a verified commercial-vehicle result unless the corresponding data has been secured.

### 1.3 Where these requirements appear in the abstract

Use the submitted six-page PDF as the scientific source of truth. The relevant visual sections are:

- **Page 2:** proposed solution/novelty, blended LCI labels, provenance-driven uncertainty, transparent India adaptation, functional units, and cradle-to-gate boundary.
- **Page 3:** inventory and India adaptation, provenance/pedigree record, and the classification flow from Indian Primary to Indian Adapted to Global Proxy.
- **Page 4:** CEA electricity scenarios and corrections, uncertainty approach, Monte Carlo settings, and validation/plausibility checks.
- **Page 5:** data strategy, source limitations/licensing, implementation phases, and deliverables.
- **Page 6:** risks/mitigations, disclosure expectations, and mapping to challenge criteria.

The verified figures on page 1 are proposal context. Do not hard-code them as LCA input factors unless the corresponding factor, scope, and source are separately represented in the inventory/source register.

The abstract's original roadmap refers to 1 November–16 December 2026 and a 16–18 December 2026 final. Treat those dates as proposal context, not hard-coded application logic. Given the current date (13 December 2026), prioritise one complete auditable vertical slice over broad unfinished feature coverage; confirm any revised organiser schedule with the team.

---

## 2. What to create

Create a working web application with the following end-to-end path:

1. A user creates or opens an LCA study.
2. The user selects the product system, functional unit, boundary, chemistry, geography, and scenario assumptions.
3. The user inspects or imports a bill of materials (BoM), process inventory, energy use, and inbound logistics.
4. Every material/process exchange links to a source record, provenance class, unit, geography, year/version, and uncertainty/pedigree metadata.
5. The engine calculates a deterministic cradle-to-gate GHG result for the selected functional unit and scenario.
6. The uncertainty module runs Monte Carlo analysis and reports the median and 5th–95th percentile range, with the seed and run count recorded.
7. The user compares supported scenarios and sees contribution breakdowns, sensitivity drivers, and the share of the result resting on each provenance class.
8. The user can drill from every headline figure to its inputs, assumptions, source records, transformations, and calculation version.
9. The user can export a reproducible methodology/result pack for the case study and demonstration.

### 2.1 Product-system support

The data model and UI must support two distinct product-system families from the abstract:

**A. Li-ion battery pack**

- Chemistries: LFP and NMC, including NMC811 where the underlying study/input actually specifies it.
- Functional unit for the baseline implementation: **1 kWh nominal battery-pack energy**.
- Do not assume a cell-level result is a pack-level result. Model cell, pack components, pack assembly, and pack losses/overheads as separate inventory elements where the source data supports them.

**B. Electric powertrain**

- Components may include motor, controller, charger, and DC-DC converter.
- Start with one representative e-2W/e-3W powertrain configuration and document exactly what is included.
- Use the abstract's declared functional unit: one representative powertrain (and optionally a separately reported per-kg result where mass is known).
- Do not compare the powertrain result directly with the battery-pack result. They have different functional units and product boundaries.

Keep both product families possible in the schema, but do not expand into a full vehicle, ICE, hybrid, use-phase, or full cradle-to-grave model before the P0 workflow is reliable.

### 2.2 Baseline boundary

The baseline cradle-to-gate boundary should explicitly include, where represented by inventory data:

1. Raw-material extraction.
2. Material processing.
3. Cell and/or component manufacturing.
4. Pack or powertrain assembly.
5. Inbound logistics to the stated factory gate.

Keep these outside the core result:

- Vehicle use phase and charging over lifetime.
- Maintenance and replacement during use.
- End-of-life processing and recycling credits.

EOL can be enabled as a **separate extension** with a visible label, separate totals, and documented recycling/allocation conventions. Never add EOL credits silently to the cradle-to-gate total.

### 2.3 India-adaptation scenarios to implement

At minimum, the scenario model must allow the following assumptions to be changed independently and compared:

- **Electricity:** CEA grid factor edition/FY; documented delivery-loss adjustment; explicit treatment of omitted CH4/N2O and upstream fuel-chain emissions; optional user-defined low-carbon site scenario only when clearly marked as an assumption.
- **Cell origin:** imported cells (for example, East Asian production plus shipping) versus India-manufactured cells, only where the manufacturing inventory can be justified. Never assume “Indian pack assembly” means “Indian cells”.
- **Chemistry:** LFP versus NMC/NMC811 when comparable source inventory exists.
- **Freight:** mode, stated distance, and emission-factor source. Never show an assumed distance as observed fact.
- **Recycled content / EOL:** only as a documented scenario or separate extension; state the allocation method and uncertainty.

The abstract's initial electricity references are:

| Scenario/reference | CEA edition and period | Reported factor |
|---|---|---:|
| Base | CO2 Baseline Database v22.0, FY 2025–26 | 0.675 tCO2/MWh |
| Temporal sensitivity | v21.0, FY 2024–25 | 0.710 tCO2/MWh |
| Temporal sensitivity | v20.0, FY 2023–24 | 0.727 tCO2/MWh |

Store the units exactly as received and perform explicit, tested conversions. These are generation-side CO2 factors, not automatically complete delivered-electricity CO2e factors. The abstract calls for a documented transmission/distribution-loss adjustment and explicit treatment of CH4/N2O and upstream fuel-chain emissions from the LCI database. Prevent double counting. Do not hard-code the approximate third-party “conservative” value mentioned in the abstract as an official CEA factor; verify it from the CEA workbook before adding it as a selectable scenario.

---

## 3. Bloomberg Terminal feature selection

Use `bloomberg-terminal.md` as a source of interaction patterns, not as a product backlog. The numbered references below correspond to the 71-capability catalogue in that file.

### 3.1 Implement or adapt

| Bloomberg reference | Feature pattern | HaritVahan implementation |
|---:|---|---|
| 6 | Instrument/entity lookup | Search studies, product systems, materials, processes, sources, and benchmark records. |
| 9 | Derived metrics | LCA results, emissions intensity, contribution shares, uncertainty intervals, and scenario deltas with documented definitions. |
| 13 | Economic indicators | Adapt to versioned CEA grid-emissions factors and other approved Indian energy parameters; do not build a macroeconomic terminal. |
| 15 | Interactive charting | Contribution charts, scenario comparisons, uncertainty intervals, and Monte Carlo distributions. |
| 16 | Multi-instrument comparison | Compare scenarios or comparable product variants only when functional unit, boundary, and method are aligned. |
| 24 | Heatmaps/composites | Sensitivity-driver and provenance-quality matrices where they clarify the analysis. |
| 25 | Geographic mapping | Optional, restrained origin/freight/region context. A map is not a core requirement; never imply precise facility locations without evidence. |
| 26 | Annotations/templates | Attach methodology notes and assumption annotations to studies, scenarios, and results. |
| 27 | Export/presentation output | Export study inputs, assumptions, results, evidence register, and charts to CSV/JSON and a readable report. |
| 28 | Back-testing/optimisation | Adapt to repeatable benchmark reproduction and scenario/sensitivity runs; do not add investment-strategy tooling. |
| 31, 58 | Breaking/user-defined alerts | Defer except for visible ingestion/validation failures and stale source warnings in the MVP. |
| 41 | Document/research search | Search the approved source register and imported literature/policy documents. |
| 42 | AI-assisted summaries/Q&A | Later phase only; summaries must cite study inputs and source records. AI cannot invent factors or perform authoritative LCA arithmetic. |
| 47 | Scenario/stress testing | Core feature: electricity, cell origin, chemistry, freight, and recycled-content scenarios. |
| 48 | Factor-risk analysis | Adapt to contribution and sensitivity analysis, including rank-correlation drivers from Monte Carlo. |
| 55 | Custom workspace | A study workspace with scope, inventory, scenarios, results, validation, and evidence panels. |
| 56, 57 | Watchlists/saved layouts | Saved studies, scenario sets, comparison sets, and reusable filters. |
| 62, 63 | Shared notes/collaborative analysis | Basic study notes and exportable review comments; full real-time co-editing is not required for MVP. |
| 67 | Excel integration | CSV import/export first; Excel-compatible exports are sufficient for the prototype. |
| 68 | Programmatic data access | Versioned internal API and documented import schema; public API keys/partner integrations are later work. |
| 69 | Programmatic analytics environment | Keep the LCA calculation service modular and callable; do not build a notebook platform. |
| 70 | Training/education | Include concise methodology help, field definitions, and an in-product explanation of provenance labels. |
| 71 | ESG/sustainability information | Use the LCA GHG result and its assumptions. Do not add generic ESG ratings or scores. |

### 3.2 Explicitly drop from the build

Do **not** build these Bloomberg capabilities for this challenge prototype:

- **1–5:** cross-asset coverage, real-time/delayed securities quotes, market depth, trading venues.
- **7–12:** general issuer profiles, financial statements, financial ratios, analyst consensus, shareholdings, corporate actions.
- **14:** financial-market calendars.
- **17–23:** technical trading studies, relative securities performance, yield curves, fixed-income, FX, commodities, and derivatives analytics.
- **29–40:** live financial news, news sentiment/velocity, editorial digests, market briefings, Bloomberg Intelligence, BloombergNEF feeds, and third-party sell-side research feeds. Approved research documents may be stored and searched as evidence, but do not build a general news terminal.
- **43–46, 49:** portfolio monitoring, portfolio performance, performance attribution, multi-asset risk, liquidity assessment.
- **50–54:** order management, electronic execution, pre/in/post-trade analytics, transaction-cost analysis.
- **60–61, 64–66:** Bloomberg messaging/network, desktop/mobile access infrastructure, Bloomberg-specific authentication. Use ordinary secure web-app authentication appropriate to the prototype instead.

Also drop these generic EV-terminal ideas from the MVP even though they appear in `bloomberg-terminal.md`:

- Live public charging-station status, charging-session telemetry, charger uptime/utilisation, charger navigation, route planning, and charger-network maps.
- Vehicle sales/registration market dashboards, manufacturer stock/financial dashboards, investor watchlists, and company news feeds.
- Real-time fleet monitoring or a nationwide EV infrastructure command centre.
- Generic AI chatbot answers that are not grounded in this study's versioned inventory, calculation, and source evidence.

These can be reconsidered only if the LCA product is completed and a separate product brief justifies them.

---

## 4. Required application modules and boundaries

Build a modular monolith first. Each module must expose clear interfaces and own its data/logic. Do not split into microservices merely to make the architecture look larger.

### 4.1 Required modules

| Module | Owns | Must not own |
|---|---|---|
| `study` | Study CRUD, study status, scope, saved scenario sets, audit history | LCA formulas or UI chart rendering |
| `product_system` | Battery-pack and powertrain definitions, components, functional units, boundary configuration | Source ingestion or Monte Carlo execution |
| `inventory` | BoM, process nodes, exchanges, material/energy quantities, unit metadata | Provenance scoring algorithm or UI presentation |
| `sources` | Source register, documents, licences, citations, retrieval/version metadata | Scientific calculation logic |
| `provenance` | Indian Primary/Indian Adapted/Global Proxy labels, adaptation notes, pedigree dimensions and scores | Raw document ingestion and frontend widgets |
| `scenario` | Scenario definitions and resolved parameter sets for grid, origin, chemistry, freight, recycling | UI state or calculation implementation |
| `lca_engine` | Deterministic inventory × characterisation calculation; method/version control | Source scraping, UI, user sessions |
| `uncertainty` | Input distributions, Monte Carlo sampling, fixed-seed runs, quantiles, rank correlation | Deterministic base calculation or display code |
| `validation` | Unit/mass balance, benchmark corridor, direction-of-change, regression checks | Editing source values silently |
| `reporting` | Result snapshots, provenance shares, contribution tables, report/export payloads | Recalculating data independently of the engine |
| `api` | Authenticated/versioned API, request validation, orchestration | Domain rules duplicated from modules |
| `web` | Study workspace, tables, charts, filters, drill-down, accessibility | Scientific formulas or source-specific scraping |

### 4.2 Suggested repository layout

Adapt this layout to the existing repository if one already exists. Do not reorganise the whole project just for naming consistency.

```text
/
├── agents.md
├── features.md
├── bloomberg-terminal.md
├── README.md
├── docs/
│   ├── architecture.md
│   ├── methodology.md
│   ├── data-dictionary.md
│   ├── source-register.md
│   ├── decisions/
│   ├── api-contracts/
│   └── agent-work-orders/
├── apps/
│   └── web/
│       └── src/
│           ├── app/                 # routes, app shell, global providers
│           ├── components/          # shared, domain-neutral UI components
│           ├── modules/
│           │   ├── study/
│           │   ├── product-system/
│           │   ├── inventory/
│           │   ├── provenance/
│           │   ├── scenarios/
│           │   ├── results/
│           │   └── validation/
│           ├── services/            # typed API clients only
│           └── styles/
├── services/
│   └── api/
│       ├── routes/
│       ├── schemas/                 # generated/validated API schemas
│       └── application/             # orchestration, not domain maths
├── packages/
│   └── contracts/                  # shared JSON Schema/OpenAPI contracts
├── lca_core/
│   ├── domain/
│   ├── study/
│   ├── product_system/
│   ├── inventory/
│   ├── sources/
│   ├── provenance/
│   ├── scenarios/
│   ├── calculation/
│   ├── uncertainty/
│   ├── validation/
│   └── adapters/                   # Brightway/openLCA and data-source adapters
├── data/
│   ├── samples/                    # clearly labelled synthetic/demo data
│   ├── schemas/
│   ├── reference/                  # licensed/redistributable reference data only
│   └── raw/                        # ignored by git; immutable local source snapshots
└── tests/
    ├── unit/
    ├── contract/
    ├── integration/
    ├── e2e/
    ├── regression/
    └── fixtures/
```

### 4.3 Dependency direction

Keep dependencies moving inward:

- UI → typed API client → API/application layer → domain modules.
- Domain modules must not import frontend code, provider SDKs, scraping clients, or framework-specific request objects.
- The calculation engine accepts validated domain objects and returns typed result objects.
- Source connectors write raw snapshots and source metadata; they do not directly write curated dashboard values.
- Brightway/openLCA or other LCA systems must be accessed through an adapter interface. No UI component may call an engine-specific API directly.
- A change in one data provider must be contained in its connector/adapter and mapping tests.

### 4.4 Technology defaults if the repository has no established stack

Do not replace an existing working stack just to match these suggestions. If starting from an empty repository, use a deliberately small, familiar stack:

- **Frontend:** React + TypeScript; feature modules and shared design tokens; ECharts or Plotly for charts.
- **API:** Python + FastAPI + Pydantic schemas.
- **LCA/domain calculations:** Python with NumPy/SciPy where needed; isolate Brightway/openLCA through an adapter.
- **Persistence:** PostgreSQL for studies, inventory, sources, scenarios, and result metadata; raw source files in local/object storage with immutable identifiers.
- **Contracts:** JSON Schema/OpenAPI with generated or validated typed clients.
- **Tests:** pytest for Python, a standard TypeScript test runner for frontend modules, and Playwright or equivalent for core user journeys.
- **Jobs:** a background task/worker for 10,000-run Monte Carlo if it would block API requests. Do not add Kafka, Spark, a vector database, or a distributed microservice architecture without a measured need.

### 4.5 Adapter contracts

Implement adapters behind stable interfaces:

- `SourceAdapter`: fetch/import source content, return immutable raw artifact reference + metadata.
- `InventoryImporter`: transform a known source format into canonical inventory exchanges without discarding original fields.
- `LcaCalculationAdapter`: accept a canonical product system, inventory, scenario, and method version; return characterised GHG contributions and calculation metadata.
- `UncertaintyRunner`: accept a deterministic calculation definition plus distributions and sampling settings; return run metadata, quantiles, and sensitivity measures.
- `ExportAdapter`: serialise the canonical study/result package into CSV/JSON and report formats.

A provider-specific agent may implement one adapter, but cannot change the shared interface unilaterally.

---

## 5. Agent collaboration across providers and time

The codebase must be understandable by a new agent (OpenAI, Anthropic, Google, local model, or a human developer) joining later with no access to the original chat history.

### 5.1 Provider-neutral operating rules

- Do not assume a particular AI provider, model, orchestration framework, memory system, or hidden prompt format.
- Store durable instructions in repository files: `agents.md`, `features.md`, architecture docs, data contracts, and work orders.
- Every work order must be self-contained. Include goal, context, files/modules to touch, public interfaces, constraints, acceptance criteria, commands to run, and expected evidence of passing tests.
- Agents must inspect the current repository and run the existing tests before editing. Never assume the codebase matches a prior agent's report.
- Agents must read the latest contracts and relevant ADRs before implementing.
- Agents may not rely on unrecorded decisions from chat history. If a decision matters, write it to the repository.
- Avoid broad refactors, unrequested framework changes, and dependency additions.

### 5.2 Module ownership and parallel work

Assign one owner per module/work order. Multiple agents may work at different times, but do not assign two agents to edit the same domain module or shared contract simultaneously.

Suggested work streams:

| Agent/work stream | Ownership | Depends on |
|---|---|---|
| A — architecture/contracts | Domain glossary, JSON Schema/OpenAPI, versioning, ADRs | Initial scope agreement |
| B — sources/data | Source register, raw snapshots, CSV/JSON importers, source metadata | Contract v1 |
| C — inventory/provenance | Canonical exchanges, unit validation, provenance tags, pedigree matrix | Contract v1; source mapping |
| D — LCA engine | Deterministic calculation adapter, method/version handling, contribution output | Canonical inventory and scenario contracts |
| E — uncertainty/validation | Distributions, 10,000-run Monte Carlo, fixed seed, quantiles, benchmark and direction tests | Stable calculation interface |
| F — API | Study/scenario/result/validation endpoints and orchestration | Stable domain interfaces |
| G — frontend shell/workspace | Navigation, study workspace, forms, shared filter state | API contracts and design tokens |
| H — visualisation/reporting | Contribution charts, scenario comparisons, provenance and uncertainty views, exports | Stable result payloads |
| I — integration/QA | End-to-end workflows, regression suite, test data, release checklist | All P0 modules |

For a small team, one agent can own multiple work streams; module boundaries still apply.

### 5.3 Contract-first hand-off protocol

Before one agent depends on another module:

1. The contract owner writes or updates the JSON Schema/OpenAPI definition and a short example payload.
2. The change is recorded in `docs/decisions/` if it changes domain semantics, units, boundaries, or public API behaviour.
3. The owning agent adds contract tests and a compatibility note.
4. Dependent agents implement against the contract, not against the other agent's unfinished internal code.
5. Breaking changes require a version bump and migration plan. Never silently rename a field or change a unit.

Use semantic versioning for shared contracts. Prefer additive, backward-compatible changes. Deprecate before removing.

### 5.4 Work-order template

Every agent task must follow this format (copy it into `docs/agent-work-orders/`):

```markdown
# Work Order: <short title>

## Goal
One measurable outcome.

## Context
Relevant sections of agents.md, features.md, methodology.md, and current ADRs.

## Owned module
The only module this task may modify, plus explicitly approved shared files.

## Inputs and contracts
Exact schema/interface names, example payloads, fixtures, and dependency versions.

## Required behaviour
Numbered requirements with observable outcomes.

## Non-goals
Features and files that must not be changed.

## Acceptance criteria
Specific tests, expected values/invariants, and UI/API behaviour.

## Commands to run
Lint, type-check, unit, integration, and relevant e2e commands.

## Handover
Files changed, decisions made, tests and results, known limitations, and next safe task.
```

### 5.5 Shared-file conflict rules

- `packages/contracts/`, `docs/methodology.md`, `docs/data-dictionary.md`, and `docs/architecture.md` are controlled files. Only the designated contract/documentation owner changes them, unless the work order explicitly delegates a change.
- Do not let multiple agents rewrite app routing, global state, shared CSS/tokens, dependency lockfiles, or database migrations concurrently.
- A feature branch should contain one bounded module change and its tests. Merge through a human or designated integration agent.
- If two agents independently produce different implementations, compare them against acceptance tests and contracts; do not combine code blindly.
- Record architectural choices in ADRs. Do not treat an agent's confident explanation as proof that a dependency or dataset is licensed, accurate, or available.

---

## 6. Data and scientific integrity requirements

### 6.1 Canonical inventory exchange

Every exchange should support, at minimum:

- `exchange_id`, `study_id`, `product_system_id`, `process_id`.
- `flow_name`, `flow_category`, `quantity`, `unit`.
- `geography`, `reference_year`, `source_id`, `source_version`, `retrieved_at`.
- `provenance_class`: `INDIAN_PRIMARY`, `INDIAN_ADAPTED`, or `GLOBAL_PROXY`.
- `adaptation_method` and `adaptation_parameters` for Indian Adapted values.
- `pedigree_scores`: reliability, completeness, temporal, geographical, and technological representativeness.
- `uncertainty_spec` or an explicit `NOT_QUANTIFIED` state with reason.
- `licence_id`/usage restriction and a limitations note.
- Original source value/unit and canonical converted value/unit, with conversion method.

Do not overwrite the original value when normalising units. Retain both original and canonical representations.

### 6.2 Provenance classes

- **Indian Primary:** traceable Indian measurement/dataset directly supports the exchange.
- **Indian Adapted:** a secondary/global value is adjusted using a documented Indian-specific parameter. Record the original value, India adjustment, equation, and references.
- **Global Proxy:** a global value is used because a defensible Indian replacement is not available. Flag it clearly and identify it as a target for future data collection.

These labels describe origin/adaptation, not quality by themselves. A primary value can still be incomplete or uncertain.

Calculate and display how much of the result rests on each class. The method used to compute provenance contribution shares must be documented, especially where credits/negative contributions exist. Never substitute simple row counts for contribution shares.

### 6.3 Uncertainty and pedigree

- Pedigree dimensions: reliability, completeness, temporal representativeness, geographical representativeness, and technological representativeness.
- Derive uncertainty parameters from an approved pedigree matrix and document the mapping/version.
- Use lognormal spreads where justified by the abstract's pedigree approach.
- When a parameter lacks evidence for a distribution, use an explicitly justified low/base/high or uniform/triangular range. Never invent a distribution because the simulation needs one.
- Default demonstration settings: 10,000 runs and a fixed, recorded seed. Run count and seed must be configurable for development, but final reproducible runs must preserve both.
- Report median and 5th–95th percentile. Identify variance drivers using rank correlation or the agreed documented method.
- Keep **within-scenario input uncertainty** visually separate from **between-scenario assumption spread**.

### 6.4 Calculation integrity

The calculation layer should implement the documented inventory-factor relationship:

\[
GHG_s = \sum_i A_{i,s} \times EF_{i,s}
\]

where `A` is the amount of exchange `i` under scenario `s`, and `EF` is its applicable LCI/characterisation factor. Unit conversion, allocation, scaling, geography, time, and factor version must be explicit and testable. Do not implement this as frontend arithmetic.

Use GWP100/IPCC AR6 factors with a recorded version. Keep gas-specific inventory values and characterisation factors traceable. Do not claim that a generation-side CO2 grid factor alone is a full delivered-electricity CO2e factor.

### 6.5 Data-source and licence integrity

- Apply for any ecoinvent educational licence at the start if the team intends to use it. Confirm current licence terms and permission before loading data.
- Do not commit licensed databases, API secrets, private partner files, or restricted source dumps to Git.
- Maintain an open-data/published-study fallback if licence approval is delayed.
- Supplier data may be used only with permission and traceability.
- Every synthetic/test input must carry an explicit `SYNTHETIC` label and must never be presented as measured Indian data.
- The source register must state the access method, licence/terms, allowed use, attribution, historical coverage, and update date.

---

## 7. UI and design-system instructions

Build an original, information-dense analyst workbench. Do not clone Bloomberg's orange/black identity or exact layouts.

### 7.1 Main navigation

Keep the first-level navigation limited to:

1. **Overview** — selected study, functional unit, headline GHG result, provenance mix, uncertainty, and validation state.
2. **Studies** — create/open/duplicate/archive studies.
3. **Inventory** — BoM, process stages, exchanges, units, and source links.
4. **Provenance** — source register, provenance classes, adaptation notes, pedigree matrix.
5. **Scenarios** — electricity, cell origin, chemistry, freight, recycled content/EOL extension.
6. **Results** — deterministic result, contributions, scenario comparison, uncertainty, sensitivity.
7. **Validation** — benchmark reproduction, plausibility corridor, mass/unit checks, direction tests.
8. **Methodology & Export** — boundary, assumptions, limitations, data citations, exports.

### 7.2 Required interaction patterns

- Global study context must remain visible: product system, functional unit, boundary, geography, method/version, and scenario.
- Filters must have one shared source of truth. Never show a national/global result beside a filtered study result without labelling the difference.
- KPI cards must drill into the underlying calculation and evidence.
- Tables must support search, sort, filter, pagination/virtualisation, column units, null-state explanation, and export where relevant.
- Charts must display units, boundary, source/method version, and whether values are measured, adapted, proxy, or modelled.
- Scenario comparisons must not permit incompatible functional units/boundaries. Disable the compare action and explain why.
- Use explicit labels, patterns, and icons as well as colour; never rely on red/green alone.
- Provide loading, empty, stale, partial, failed, and uncertainty states. No silent zero values.
- Keep assumptions visible near results. A user must not need to open an AI chat to learn which assumptions produced the number.

### 7.3 Modular design system for agents

The frontend must be modular at both the page and component level so a different AI provider or developer can safely extend one area later.

- Centralise design tokens (colour roles, typography scale, spacing, radii, borders, elevations, breakpoints, and chart series roles) in one documented token layer. Do not hard-code visual values independently in every feature module.
- Keep shared primitives domain-neutral: `AppShell`, `PageHeader`, `Panel`, `KpiTile`, `DataTable`, `FilterBar`, `SourceBadge`, `ProvenanceBadge`, `StatusLabel`, `ChartFrame`, `EmptyState`, `ErrorState`, `DetailDrawer`, and `ConfirmDialog`.
- Put domain-specific compositions inside their owning feature module (for example, `results/ContributionChart` or `provenance/PedigreeMatrix`). Shared primitives must not import domain modules.
- Each component must have a small typed public API, documented props, empty/loading/error states, and a story/example or visual test where the tooling supports it.
- Feature modules own their local styles and tests. Global styles are reserved for tokens, reset, typography, and application layout. Avoid global selectors that can unexpectedly break another agent's module.
- Use CSS variables/design tokens for themes. Do not make one feature agent responsible for rewriting the entire theme to style a single panel.
- Shared navigation, app shell, tokens, global state, and reusable components have a designated owner. Feature agents should request changes through a small component contract or work order rather than editing these files concurrently.
- Keep chart configuration and data transformation separate: chart components receive typed, already-validated series and labels; they do not calculate LCA values.

### 7.4 Visual priority

The main overview should emphasise, in order:

1. GHG result and functional unit.
2. Scope/boundary and selected scenario.
3. Uncertainty interval and Monte Carlo settings.
4. Indian Primary / Indian Adapted / Global Proxy contribution share.
5. Process-stage/material contribution breakdown.
6. Validation status and source freshness.

Do not fill the screen with decorative charts, fake live tickers, stock-style price flashes, or unsupported national EV KPIs.

---

## 8. Test every feature before shipping

**No feature is complete because it renders, compiles, or returns HTTP 200.** The feature owner must supply automated test evidence and a short manual verification record before marking it done.

### 8.1 Required test layers

| Test layer | What it proves | Required for |
|---|---|---|
| Unit tests | Domain rules, conversions, formulas, null handling, boundary logic | Every domain module |
| Contract tests | Input/output schemas and backward-compatible APIs | Every module boundary and adapter |
| Integration tests | Ingestion → canonical data → calculation → result API | Every end-to-end data path |
| Regression tests | Known fixture results do not change unexpectedly | Calculation engine, scenario resolver, exports |
| End-to-end tests | A user can complete the workflow in the UI | Every P0 user journey |
| Visual/accessibility checks | Layout, keyboard use, contrast, responsive behaviour, clear statuses | Every user-facing feature |
| Performance tests | Large BoM tables, charts, Monte Carlo progress/results, repeated API calls | Before release |
| Security/licence checks | Secrets, access boundaries, uploaded files, source rights | Before release |

### 8.2 Mandatory scientific tests

At minimum, add automated tests for:

1. Unit conversions preserve physical quantities (e.g. t/MWh to kg/kWh) and reject incompatible dimensions.
2. Pack and powertrain functional units cannot be compared as if equivalent.
3. Cradle-to-gate totals exclude use phase, maintenance, and EOL unless a separately labelled extension is requested.
4. EOL credits never silently reduce the core cradle-to-gate result.
5. All exchanges have a provenance class and source or an explicit unresolved-data status.
6. Original source values and units survive normalisation.
7. The same fixed seed and same inputs produce reproducible Monte Carlo outputs within an agreed deterministic tolerance.
8. Increasing the grid factor while holding other inputs constant does not reduce electricity-related GHG results.
9. Reducing the grid factor while holding other inputs constant does not increase electricity-related GHG results.
10. A mass-balance check catches missing/duplicated BoM mass where the system boundary requires closure.
11. Benchmark results are compared only after matching chemistry, functional unit, boundary, geography, and method; any gap is explained.
12. Provenance shares reconcile to the documented total/share convention.
13. Missing values are not coerced to zero.
14. An ingestion failure or partial source response is visible and cannot overwrite the last known good snapshot silently.
15. Exported values and methodology match the values shown in the UI.

### 8.3 Benchmark and plausibility tests from the abstract

The abstract provides preliminary plausibility corridors from secondary compilations. Use these as **smoke checks**, not authoritative calibration targets:

- LFP cell-level GHG range: approximately **31–71 kgCO2e/kWh**.
- NMC811 cell-level GHG range: approximately **59–115 kgCO2e/kWh**.
- Secondary location comparison: Europe approximately **57**, US/South Korea approximately **67**, China approximately **90–96 kgCO2e/kWh**.

These are not directly comparable to a finished pack or a complete powertrain unless the product boundary and functional unit are reconciled. The abstract itself calls for replacing the secondary compilation with systematic literature evidence before final use. Mark the source and confidence of these corridors in the UI.

### 8.4 Definition of done for every feature

A feature may be marked **Done** only when all conditions are met:

- [ ] Acceptance criteria in `features.md` are satisfied.
- [ ] Unit and contract tests are added and pass.
- [ ] Relevant integration/e2e tests pass.
- [ ] A regression fixture exists for scientific calculations or data transformations.
- [ ] Loading, empty, partial, failure, and stale states are handled where applicable.
- [ ] Units, scope, source/provenance, and method version are visible where applicable.
- [ ] No placeholder, synthetic, or proxy value is presented as measured Indian primary data.
- [ ] No restricted/licensed source content is committed or redistributed improperly.
- [ ] The owning agent provides changed-file list, test commands/results, screenshots or API examples, known limitations, and handover notes.
- [ ] Integration agent or human reviewer verifies the feature against the running application.

Do not ship a feature with a failing scientific regression test. Do not hide a known failure behind a UI label.

---

## 9. Delivery sequence

Build vertically, so a working scientific workflow exists early. Prefer one complete auditable case study over many empty dashboard panels.

### Phase 0 — Repository and contracts

- Inspect the existing repository, dependencies, and tests.
- Create architecture/methodology/data-dictionary/source-register documents.
- Freeze scope, product-system and functional-unit contracts, provenance schema, and result schema.
- Add synthetic fixtures with visible labels.

**Exit gate:** a new agent can understand the system from repository documents alone; contracts validate sample payloads.

### Phase 1 — One deterministic baseline

- Create a study and product system.
- Load one representative e-2W/e-3W battery-pack or powertrain inventory (choose the better-supported data path; do not fake missing data).
- Show material/process inventory and source/provenance data.
- Calculate a deterministic GWP100 cradle-to-gate result.
- Drill into every result contribution.

**Exit gate:** result reproduces from saved inputs and method version; all units and boundaries are explicit.

### Phase 2 — India adaptation and scenarios

- Add CEA electricity factor editions and documented delivered-electricity adjustments.
- Add cell-origin, chemistry, and freight scenarios where inputs exist.
- Add separate EOL extension, not included in core.
- Add comparable-scenario checks.

**Exit gate:** scenario delta can be explained by changed inputs; non-comparable comparisons are blocked.

### Phase 3 — Uncertainty and validation

- Add pedigree scoring and uncertainty distributions.
- Add 10,000-run fixed-seed Monte Carlo, quantiles, and sensitivity ranking.
- Add mass/unit checks, direction tests, and benchmark/plausibility corridor reporting.

**Exit gate:** reproducible uncertainty result; scenario spread and within-scenario uncertainty are separate; validation failures are visible.

### Phase 4 — Analyst workbench and export

- Complete study workspace, contribution charts, scenario tables, source explorer, methodology view, and report export.
- Add saved studies and scenario sets.
- Add UI/API end-to-end tests and performance/accessibility checks.

**Exit gate:** a reviewer can complete the full case study, inspect evidence, and export a reproducible result package.

### Phase 5 — Optional features only after P0 is stable

- Citation-grounded AI document summaries and evidence Q&A.
- More chemistries/product families and better primary supplier data.
- More impact categories where supported.
- Team collaboration and advanced source automation.

Do not begin Phase 5 while any P0 feature or scientific acceptance test is failing.

---

## 10. Release checklist

Before a demo or hand-off, the integration owner must verify:

- [ ] The app describes itself as an India-adjusted LCA workbench, not a full EV infrastructure terminal.
- [ ] The selected product system, functional unit, boundary, method, and scenario are obvious.
- [ ] One complete case study can be run end to end.
- [ ] Every inventory exchange has source/provenance status or a documented gap.
- [ ] CEA factor edition, FY, unit, and delivery adjustment are visible.
- [ ] Cell origin and freight assumptions are explicit.
- [ ] Core cradle-to-gate totals are kept separate from use-phase and EOL extensions.
- [ ] Monte Carlo run count, seed, median, 5th–95th percentile, and sensitivity drivers are available.
- [ ] Provenance contribution shares are shown and method-defined.
- [ ] Benchmark comparisons disclose scope and functional-unit alignment.
- [ ] Synthetic/demo data is clearly labelled.
- [ ] Exports reconcile to on-screen results.
- [ ] All P0 tests pass; no scientific regression is waived silently.
- [ ] Open limitations, data gaps, licences, and AI/software disclosures are included in the final methodology/demo.

---

## 11. Non-negotiable project principle

**Trustworthy evidence first; analytical correctness second; visual polish third; breadth last.** The product succeeds when a reviewer can challenge any number, trace it to a source, understand how it was adapted for India, rerun the calculation, and see how uncertainty changes the conclusion.
