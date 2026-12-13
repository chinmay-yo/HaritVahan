# Verification record

Manual verification against the running application (agents.md §8.4), with the automated evidence for each P0 feature. Recorded on 14 Dec 2026 against commit `main` with a fresh database (seeded studies `ST-LFP-CASE`, `ST-NMC811-VARIANT`, `ST-PT-SYNTHETIC`). Screenshots are in [`docs/screenshots/`](screenshots).

## Automated evidence

| Suite | Command | Result |
|---|---|---|
| Python: unit, contract, integration, regression, security, performance | `HV_NO_AUTOAPP=1 python3 -m pytest -q tests` | 116 passed (e2e module skipped unless enabled) |
| Browser journeys (Playwright + Chrome) | `HV_E2E=1 python3 -m pytest -q tests/e2e` | 15 passed |
| Front-end unit tests | `cd apps/web && npm test` | 6 passed |
| Type check | `cd apps/web && npm run typecheck` | 0 errors |
| Reference data reproducible | `python3 scripts/build_reference_data.py && git diff --exit-code data/reference` | no drift |

## P0 features

| Feature | What was checked by hand | Automated tests | Screenshot |
|---|---|---|---|
| P0.1 Study workspace and versioning | Created a study, duplicated and archived one, edited scope (new version), compared v1/v2 (change list and result delta), saw saved runs with input hashes | `test_journey_a_*` (API and browser), `test_immutability_enforced_in_database` | 14-studies |
| P0.2 Product system and boundary | Boundary list on Overview and diagram on Methodology; pack-vs-powertrain comparison disabled with the functional-unit reason; EOL shown only as a separate extension | `test_pack_versus_powertrain_comparison_is_blocked_with_a_reason`, engine EOL-separation tests | 01-overview, 13-methodology-export, 16-eol-extension |
| P0.3 Inventory | Search, sort, shared filters, units in headers, original source values, row drill-down; manual entry rejected without a provenance class, then accepted | `test_journey_a_*`, importer unit tests | 02-inventory-drawer |
| P0.4 Sources and ingestion | Failed CSV shows MISSING_COLUMNS and "never overwrite"; history lists failed imports; source drawer shows licence, values used with locators and usage | `test_failed_import_never_replaces_the_inventory`, `test_ingestion_failure_never_overwrites_last_good`, security tests | 02-inventory-drawer |
| P0.5 Provenance | Class definitions, contribution-weighted shares (IA 0.2%, GP 99.8%), blended-framework statement, proxy replacement plan with reasons and future data | provenance unit tests, `test_overview_puts_result_context_uncertainty_and_provenance_first` | 03-provenance-mix, 05-proxy-plan |
| P0.6 Pedigree and uncertainty inputs | Pedigree heatmap for exchanges and factors, variance mapping table, distribution text per input, pedigree required on import | pedigree unit tests, `test_pedigree_lognormal_without_scores_is_rejected` | 04-pedigree-matrix |
| P0.7 India electricity model | Edition, FY, original and converted units, T&D option, CH₄/N₂O and upstream treatment, blocked conservative edition, CEA trend chart | electricity direction and ×1000 tests, `test_journey_b_*` | 06-scenario-builder |
| P0.8 Cell origin, chemistry, freight | Imported vs domestic cells explained as moving cell manufacture only; assumed distances labelled; rail marked unresolved; NMC811 compared via Results | scenario resolver tests | 06-scenario-builder |
| P0.9 Deterministic engine | "How the total is built" drawer: formula, reconciliation (abs diff ~1e-14), snapshot identity | engine unit tests, golden regression | 01-overview |
| P0.10 Contributions | Stage, exchange, material, group, flow-category and gas charts, each with a table view and drill-down; filtered subtotal labelled | `test_shared_filters_apply_across_inventory_and_results` | 07-results-contributions |
| P0.11 Monte Carlo and sensitivity | 2,000-run job with progress; median and P5–P95; tornado drivers open input, exchange and sources; spread chart separate | `test_journey_d_*`, Monte Carlo reproducibility tests, performance test | 09-results-uncertainty, 10-results-sensitivity, 11-results-spread |
| P0.12 Validation and benchmarks | 17 checks with details and affected inputs; reproduction of EES 2025 (gap explained by cell energy); corridors with level matching | `test_journey_e_*`, validation unit tests | 12-validation |
| P0.13 Drill-down and export | Headline → stage → exchange → source; ZIP package reproduces the total with `reproduce.py`; PDF/HTML/XLSX/CSV/JSON downloads | `test_journey_e_*`, export reconciliation tests | 13-methodology-export |

## UI verification (features.md §12.2)

- Loading, empty, error and stale states: Overview without a Monte Carlo run shows an empty state with a run action; a changed version marks the Monte Carlo result stale; API failures render an error with code and retry (component examples at `#/components`).
- Study context stays visible in the two-row context bar on every page and is not covered by drawers.
- Filters are one shared state in the URL and apply to Inventory, Results and Provenance.
- Every result chart has a Chart/Table switch and drill-down.
- Provenance uses colour plus texture plus a code (IP solid, IA hatched, GP dotted, SYN cross-hatched); statuses are stamps with glyph, border style and word. Token contrast is tested (text ≥ 4.5:1, marks ≥ 3:1).
- Layout checked at 1920×1080, 1440×900, 1280×720 and 390×844 without horizontal page overflow; keyboard reaches the skip link first; accessibility basics (names, labels, unique ids, one h1) pass on every section.

## Release checklist v1.0.0 (agents.md §10)

| Check | Evidence |
|---|---|
| Describes itself as an India-adjusted LCA workbench, not an EV infrastructure terminal | Page title, Overview header and README; no charging or fleet features |
| Product system, functional unit, boundary, method and scenario are obvious | Two-row context bar on every page (screenshots 01, 15) |
| One complete case study runs end to end | Browser journeys A–E (`tests/e2e`), 15 passed |
| Every exchange has source and provenance status or a documented gap | Importer rules (`MISSING_CLASS`, `MISSING_SOURCE`, `PROXY_WITHOUT_REASON`, `UNRESOLVED_NO_REASON`); X20 listed as unresolved with a first data target |
| CEA edition, FY, unit and delivery adjustment are visible | Context bar grid factor, electricity panel, Methodology page |
| Cell origin and freight assumptions are explicit | Scenario builder settings; assumed distances and the unresolved rail factor labelled |
| Core totals kept separate from use phase and EOL | EOL extension panel; validation check `EOL_SEPARATION`; engine tests |
| Monte Carlo runs, seed, median, P5–P95 and drivers available | Uncertainty and Sensitivity tabs; 10,000 runs, seed 20261216 |
| Provenance shares shown and method-defined | Provenance page, ADR-0007, methodology §5 |
| Benchmark comparisons disclose scope and functional-unit alignment | Benchmark matching table (chemistry, level, functional unit, geography, method) |
| Synthetic data clearly labelled | Synthetic notice and SYN texture on the powertrain study |
| Exports reconcile to on-screen results | `reproduce.py` prints `MATCH`; export reconciliation tests |
| All P0 tests pass; no regression waived | Automated evidence above, re-run at the release commit |
| Limitations, gaps, licences and AI/software disclosures included | Methodology §8–9, source register, deck slides 17 and 20 |

**Container image.** The release image was smoke-tested on 14 Dec 2026: health endpoint and healthcheck command pass, the workbench UI and assets are served, the baseline total is 90.11, Monte Carlo reproduces the golden statistics (baseline median 91.69, P5 85.34, P95 98.99), all six export formats download, the exported package prints `MATCH`, and the server runs as uid 10001.

## Known limitations at this record

- Pack-assembly electricity (X20) is unresolved and excluded.
- The powertrain study is synthetic.
- The LFP cell-level subtotal sits above the literature corridors; explained by cell-production energy on coal-heavy grids, not adjusted.
- Publishing the release to GitHub needs push access to the repository (see README, "Release").
