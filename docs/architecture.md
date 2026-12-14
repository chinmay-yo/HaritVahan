# Architecture

HaritVahan is a modular monolith: one Python service that owns the LCA domain and serves a versioned JSON API plus the built React workbench. Dependencies point inward (UI → typed API client → API/application layer → domain modules), and the calculation engine never imports web, storage or provider code.

```text
┌──────────────────────────── apps/web (React 19 + TypeScript, esbuild) ────────────────────────────┐
│ app/          shell, router (hash URL = single source of truth), workbench context, Ctrl+K lookup   │
│ components/   domain-neutral primitives: AppShell, PageHeader, Panel, KpiTile, DataTable, FilterBar,│
│               SourceBadge, ProvenanceBadge, StatusLabel, ChartFrame, EmptyState, ErrorState,        │
│               DetailDrawer, ConfirmDialog, Dialog, Stepper, Dropzone, Icon + SVG/CSS charts          │
│ modules/      overview · study (list, wizard) · inventory · network (supply-chain layout and SVG) · │
│               provenance · scenarios · results · validation · cars · methodology · common           │
│ services/     typed API client (api.ts), payload types (types.ts), request cache (query.ts)          │
│ styles/       tokens.css (the only token layer: Paper and Night themes), base.css                    │
└───────────────────────────────────────────── HTTP /api/v1 ───────────────────────────────────────────┘
┌──────────────────────────── services/api (Starlette, uvicorn) ─────────────────────────────────────┐
│ routes.py       route registry, request validation (schemas.py), error mapping, upload limits         │
│ application.py  Workbench orchestration: studies, versions, runs, jobs, ingestion, exports, search,    │
│                 cars comparison                                                                        │
│ db.py           SQLite (WAL): append-only versions/runs/raw artifacts/audit enforced by triggers        │
│ security.py     CSP and security headers, read-only demo mode, bearer token for edits                  │
│ openapi.py      OpenAPI 3.1 document + self-hosted docs at /api/docs                                    │
└─────────────────────────────────────────── Python calls ───────────────────────────────────────────┘
┌──────────────────────────── lca_core (pure domain, no I/O except reference loading) ──────────────────┐
│ domain/        strict Pydantic models and enums (contract 1.0.0)                                       │
│ units.py       unit registry and dimensional checks (tCO2/MWh ↔ kgCO2/kWh, TEU-km kept separate)       │
│ provenance/    class rules, pedigree matrix → lognormal σ                                               │
│ scenarios/     electricity model (CEA editions, T&D, CH4/N2O, upstream) and scenario resolver           │
│ calculation/   engine (Σ A × EF with component-level contributions), EOL extension, adapters           │
│ uncertainty/   vectorised Monte Carlo, Spearman sensitivity                                             │
│ validation/    checks, benchmarks and corridors, comparability rules                                    │
│ inventory/     CSV/JSON importer with schema-drift, unit, source and provenance checks                  │
│ study/         payload validation, copy-on-write patch operations, content hashing                      │
│ reporting/     result package, CSV/XLSX/HTML/PDF/ZIP exports, template narrative, supply-chain network   │
│ vehicles/      cars module: recipe resolver, cradle-to-grave model, Monte Carlo, component network     │
│ reference.py   loads data/reference (every value from data/reference/sources.json)                      │
└───────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

## Data flow

1. **Reference data** is built by `scripts/build_reference_data.py`, which pulls every number from a `values_used` entry in `data/reference/sources.json` by key. A value cannot enter the model without a register entry and locator.
2. **Studies** are seeded from curated product systems (`data/reference/case_studies/`, `data/samples/`). A study version stores the product system, scenarios and baseline choice as one JSON payload with a SHA-256 content hash.
3. **Edits** (scope, exchanges, parameters, scenarios, imports) are patch operations that create a new version from the current one (`409 Conflict` if the base is stale). Old versions and runs are immutable; database triggers reject `UPDATE`/`DELETE` on them.
4. **Calculation**: the resolver applies scenario settings and parameter overrides, builds the electricity factors and marks exchanges included, excluded, unresolved or inactive; the engine returns characterised contributions; the API stores the run keyed by input hash, so the same inputs return the same snapshot.
5. **Monte Carlo** runs as a background job (thread pool, synchronous in serverless) with progress, stored as an immutable run.
6. **Validation** runs the checks on the resolved inventory; exports serialise the stored snapshot (JSON, CSV bundle, XLSX, HTML, PDF, ZIP with `reproduce.py`).
7. **Ingestion** stores the raw upload immutably, parses it into canonical exchanges, and promotes a new version only when every row passes. Failed and partial imports are recorded and never replace the last good inventory. Before that, `POST /api/v1/ingest/validate` runs the same parser on a file and returns the report and a row preview without storing anything; the wizard and the import dialog use it the moment a file is chosen.
8. **Supply-chain network**: `GET /api/v1/studies/{id}/supply-chain` resolves and calculates the scenario as usual, then `lca_core/reporting/network.py` arranges the included exchanges as an in-tree rooted at the factory gate (hubs for the cell plant, pack plant and assembly; freight legs in shipping order; ghosts for excluded and unresolved exchanges). Each link carries the CO₂e accumulated below it, so the gate reconciles to the core total. It computes no new result.
9. **Cars** (ADR-0014): `data/reference/vehicles.json` describes ten cars as recipes into the source register. `lca_core/vehicles/` resolves them, takes the battery factors from the core engine's own pack results and the grid factor from the electricity model, and computes the cradle-to-grave comparison (`GET /api/v1/vehicles/compare`), one car's detail and its component network. Nothing is stored; results are cached in memory by grid and lifetime. Cars added in the workbench (ADR-0015) are stored in the `user_vehicles` table as checked car cards with their value records; their new sources go to `user_sources` as PENDING_APPROVAL. The model receives them as a separate layer (canonical JSON that is also the cache key), looks values up in the register first and then in the added cars' values, and samples each added car from its own random stream, so the curated cars' results never change. `POST /api/v1/vehicles/check` previews a card without storing anything.

## Contracts

- JSON Schemas for domain models and API payloads: `packages/contracts/schemas/` (version in `packages/contracts/VERSION`), generated by `scripts/gen_contracts.py` and validated against live responses by `tests/contract/`.
- OpenAPI 3.1: `/api/v1/openapi.json` (snapshot in `docs/api-contracts/openapi.json`).
- Adapter interfaces: `LcaCalculationAdapter` (native matrix implemented; Brightway slot raises `AdapterUnavailable`), `InventoryImporter` (CSV/JSON), `ExportAdapter` functions in `lca_core/reporting/export.py`, Monte Carlo runner `run_monte_carlo(inv, runs, seed)`.

## Front end

- The hash URL holds the page, study, scenario, shared filters (`stage`, `prov`, `status`, `scope`, `q`) and the open drill-down (`drill=exchange:X13`), so every view is linkable and the back button works.
- `WorkbenchProvider` derives the study context from the URL and shares queries (deterministic run, Monte Carlo run, validation) across panels; a small keyed cache (`services/query.ts`) deduplicates requests and supports invalidation after edits.
- Charts are hand-built SVG/CSS primitives that receive computed values; they never calculate LCA results. Every result chart has a table view and a drill-down.
- The supply-chain network is split into a pure layout (`modules/network/layout.ts`: columns by distance to the gate, tidy-tree order, grouping of small inputs, responsive widths, hover-card placement), canvas-based label fitting (`measure.ts`) and an SVG renderer (`SupplyChainWeb.tsx`) with SMIL particles that pause on request and never run under `prefers-reduced-motion` (ADR-0013).
- Dialogs (new-study wizard `new=1`, import `panel=import`, manual entry `panel=add`) are native `<dialog>` elements opened from the URL, so they are linkable and the back button closes them.
- No inline scripts, no CDNs: the API's CSP is `script-src 'self'`; fonts (Fira Sans, Bitter, a Noto Devanagari subset, all OFL) are bundled.

## Deployment

| Target | How | Notes |
|---|---|---|
| Container | `Dockerfile` (Node build stage → Python 3.13 slim runtime, non-root, healthcheck, `/data` volume) | `docker compose up --build`; the release workflow pushes to GHCR and attaches a `docker save` archive (Docker or Podman) to the GitHub Release. |
| Vercel | `vercel.json` + `api/index.py` (ASGI function, Mumbai `bom1`, Python 3.13) | SQLite in `/tmp`, re-seeded on cold start with stable IDs for seeded studies, versions and runs, so every copy agrees; Monte Carlo synchronous; read-only by default (`HV_READ_ONLY=1`). |
| Netlify | `netlify.toml` + `apps/web/scripts/netlify-redirects.mjs` | Static workbench; `/api/*` proxied to `HV_API_ORIGIN` (a container or the Vercel deployment). |

Environment variables: `HV_DB_PATH`, `HV_WEB_DIST`, `HV_DATA_DIR`, `HV_READ_ONLY`, `HV_AUTH_TOKEN`, `HV_SYNC_JOBS`, `HV_NO_AUTOAPP` (tests), `PORT`.

## Tests

| Layer | Location | What it proves |
|---|---|---|
| Unit | `tests/unit/` | units, models, provenance and pedigree rules, engine, Monte Carlo, validation, importer and versioning, supply-chain network, design-token contrast, cars model (traceability, mass balance, reconciliation, hand checks) |
| Contract | `tests/contract/` | live API responses validate against the JSON Schemas |
| Integration | `tests/integration/` | journeys A–E through the API, ingestion failure safety, immutability, annotations, security modes, exports reconcile |
| Regression | `tests/regression/` | golden totals and Monte Carlo statistics for every product system × template; reference data rebuilds without drift |
| Security / licence | `tests/security/` | no committed credentials, upload limits, metadata-only export of restricted sources, pending user sources, headers |
| Performance | `tests/performance/` | 1,000-exchange calculation, 10,000-run Monte Carlo and repeated API reads within budgets |
| Front-end unit | `apps/web/src/**/*.test.ts` | formatting, scales, provenance vocabulary, routing, CSV export, network layout and label fitting, cars helpers |
| End to end | `tests/e2e/` (`HV_E2E=1`) | Playwright + Chrome: journeys A–E (A through the wizard), blocked comparisons, shared filters, drill-down, supply-chain network, wizard file check, imports, the Cars section, accessibility basics, layouts at 1920/1280/390 px |
