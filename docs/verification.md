# Verification record

Manual verification against the running application (agents.md §8.4), with the automated evidence for each P0 feature. Recorded on 14 Dec 2026 against commit `main` (re-run after the interface redesign of ADR-0013, after adding the Cars section of ADR-0014, and after adding cars in the workbench, ADR-0015) with a fresh database (seeded studies `ST-LFP-CASE`, `ST-NMC811-VARIANT`, `ST-PT-SYNTHETIC`). Screenshots are in [`docs/screenshots/`](screenshots).

## Automated evidence

| Suite | Command | Result |
|---|---|---|
| Python: unit, contract, integration, regression, security, performance | `HV_NO_AUTOAPP=1 python3 -m pytest -q tests` | 201 passed (e2e module skipped unless enabled) |
| Browser journeys (Playwright + Chrome) | `HV_E2E=1 python3 -m pytest -q tests/e2e` | 19 passed |
| Front-end unit tests | `cd apps/web && npm test` | 31 passed |
| Type check | `cd apps/web && npm run typecheck` | 0 errors |
| Reference data reproducible | `python3 scripts/build_reference_data.py && git diff --exit-code data/reference` | no drift |

## P0 features

| Feature | What was checked by hand | Automated tests | Screenshot |
|---|---|---|---|
| P0.1 Study workspace and versioning | Created a study through the five-step wizard (product-system card, title, curated or file-based starting data, scenarios, review), duplicated and archived one, edited scope (new version), compared v1/v2 (change list and result delta), saw saved runs with input hashes in the "Versions and runs" tab | `test_journey_a_*` (API and browser), `test_wizard_checks_a_file_before_anything_is_created`, `test_immutability_enforced_in_database` | 14-studies, 19-new-study-wizard |
| P0.2 Product system and boundary | Boundary list on Overview and diagram on Methodology; pack-vs-powertrain comparison disabled with the functional-unit reason; EOL shown only as a separate extension | `test_pack_versus_powertrain_comparison_is_blocked_with_a_reason`, engine EOL-separation tests | 01-overview, 13-methodology-export, 16-eol-extension |
| P0.3 Inventory | Supply-chain network as the default tab, exchange table as the second; search, sort, shared filters (which dim non-matching nodes in the network), units in headers, original source values, row and node drill-down; manual entry (dialog) rejected without a provenance class, then accepted | `test_journey_a_*`, `test_supply_chain_network_flows_explains_and_drills_down`, importer unit tests | 02-inventory-drawer, 17-supply-chain-network |
| P0.4 Sources and ingestion | Choosing a file runs the check before anything is stored (valid-rows bar, first problems such as an unknown unit); failed CSV shows MISSING_COLUMNS and "never overwrite" after upload; history lists failed imports; source drawer shows licence, values used with locators and usage | `test_failed_import_never_replaces_the_inventory`, `test_ingestion_failure_never_overwrites_last_good`, `test_inventory_validation_checks_without_side_effects`, security tests | 02-inventory-drawer, 20-import-check |
| P0.5 Provenance | Class definitions, contribution-weighted shares (IA 0.2%, GP 99.8%), blended-framework statement, proxy replacement plan with reasons and future data | provenance unit tests, `test_overview_puts_result_context_uncertainty_and_provenance_first` | 03-provenance-mix, 05-proxy-plan |
| P0.6 Pedigree and uncertainty inputs | Pedigree heatmap for exchanges and factors, variance mapping table, distribution text per input, pedigree required on import | pedigree unit tests, `test_pedigree_lognormal_without_scores_is_rejected` | 04-pedigree-matrix |
| P0.7 India electricity model | Edition, FY, original and converted units, T&D option, CH₄/N₂O and upstream treatment, blocked conservative edition, CEA trend chart | electricity direction and ×1000 tests, `test_journey_b_*` | 06-scenario-builder |
| P0.8 Cell origin, chemistry, freight | Imported vs domestic cells explained as moving cell manufacture only; assumed distances labelled; rail marked unresolved; NMC811 compared via Results | scenario resolver tests | 06-scenario-builder |
| P0.9 Deterministic engine | "How the total is built" drawer: formula, reconciliation (abs diff ~1e-14), snapshot identity | engine unit tests, golden regression | 01-overview |
| P0.10 Contributions | Stage, exchange, material, group, flow-category and gas charts, each with a table view and drill-down; filtered subtotal labelled. Supply-chain network: gate equals the core total (90.11 baseline, 101.68 domestic cells); domestic cells move the cell plant to Tamil Nadu and drop the sea leg for cells; ghosts for excluded and unresolved exchanges carry no value; flow pauses; nodes reachable by keyboard; table view lists every step | `test_shared_filters_apply_across_inventory_and_results`, `test_supply_chain_network_flows_explains_and_drills_down`, `tests/unit/test_network.py`, `test_supply_chain_reconciles_and_moves_the_cell_plant` | 07-results-contributions, 17-supply-chain-network, 18-supply-chain-domestic, 21-overview-network |
| P0.11 Monte Carlo and sensitivity | 2,000-run job with progress; median and P5–P95; tornado drivers open input, exchange and sources; spread chart separate | `test_journey_d_*`, Monte Carlo reproducibility tests, performance test | 09-results-uncertainty, 10-results-sensitivity, 11-results-spread |
| P0.12 Validation and benchmarks | 17 checks with details and affected inputs; reproduction of EES 2025 (gap explained by cell energy); corridors with level matching | `test_journey_e_*`, validation unit tests | 12-validation |
| P0.13 Drill-down and export | Headline → stage → exchange → source; ZIP package reproduces the total with `reproduce.py`; PDF/HTML/XLSX/CSV/JSON downloads | `test_journey_e_*`, export reconciliation tests | 13-methodology-export |

## Cars section (P2, ADR-0014)

| What was checked by hand | Automated tests | Screenshot |
|---|---|---|
| The page states that the figures are screening estimates and not verified results for these models. All ten cars are listed in two rows of five with g CO₂e/km, the 90% Monte Carlo range, the phase split and the recyclability index. MG Windsor EV is selected by default. | `test_cars_section_compares_explains_and_scores_recyclability` | 22-cars-compare |
| Phase bars add up to each total: Windsor 185 = 23 + 30 + 130 + 2 g/km. The findings are computed from the data; for example, the lowest electric car is below 3 of the 5 hybrid and combustion cars. | `test_phases_reconcile_and_per_km_matches_lifetime`, findings test in `carsData.test.ts` | 22-cars-compare |
| Switching to rooftop solar changes only the electric cars (Windsor 185 → 61 g/km; Swift stays at 155). The factor line reads 0.041 kg CO₂e per kWh, and the grid chart counts all 5 electric cars below the lowest other car on solar and none on today's grid. | browser test (grid switch), `test_grid_scenarios_only_move_the_electric_cars` | 22-cars-compare |
| Payback: Windsor against Scorpio-N breaks even at about 9,000 km and is lower in 100% of runs; against Hyryder it never pays back within 6,00,000 km (0%). The probability grid and the cumulative curves agree. | `test_breakeven_is_where_the_cumulative_curves_cross`, browser test | 22-cars-compare |
| Component network: Windsor reconciles at 27.8 t CO₂e. The battery node is 3.42 t (12%) and classed Global Proxy, because 99.8% of the pack result rests on global-proxy data. Selecting a part shows its materials, recovered mass and index, and the sources open the register drawer. | `test_network_gate_equals_the_lifetime_total`, browser test | 23-cars-inside |
| The heat-map rows add up to each car's production footprint (for example 8.0 t for Windsor and 3.5 t for Swift). Empty cells mean the car has no such part. | `carsData.test.ts` (component cells) | 24-cars-components |
| End of life: indices from 7.7 to 7.9 out of 10. Recovered and lost mass is shown by material (Windsor: 1,169 of 1,495 kg recovered). The −1.60 t credit is shown beside the totals and never subtracted from them. | `test_recyclability_index_is_a_mass_ratio_out_of_ten`, browser test | 25-cars-end-of-life |
| Sources and method: every input carries a provenance class, a status and its source, and none shows as unresolved. The claimed-to-real-world step is shown. CAR-COMPOSITION, CAR-GLIDER and CAR-RECONCILE pass. | `test_every_vehicle_number_points_into_the_source_register`, `test_every_resolved_value_carries_a_provenance_class` | 26-cars-sources |

### Adding a car (ADR-0015)

| What was checked by hand | Automated tests | Screenshot |
|---|---|---|
| "Add a car" opens four steps. Next on an empty step names what is missing and moves focus to it. Choosing what kind of document a source is changes its provenance badge (maker's page Indian Primary, listing Indian Adapted). | browser test `test_adding_a_car_checks_it_shows_where_it_lands_and_can_be_removed`, `carCard.test.ts` | 27-cars-add-figures |
| Figures are typed in the source's units (82 PS, 1,250 kg, 1197 cc), with the plausible range shown. Out-of-range values, missing sources and missing locators come back in plain words beside their fields. | `test_problems_are_reported_in_plain_words_by_step`, `test_units_are_converted_and_the_conversion_is_shown` | 27-cars-add-figures |
| The check previews the example car at 194 g CO₂e/km, 5th lowest of 11, with its phase split, recyclability 7.8/10 and body share 76%, before anything is stored. The catalogue and the source register are unchanged by the check. | `test_checking_a_card_previews_the_result_and_stores_nothing` | 28-cars-add-check |
| After adding, the car is marked Added in the strip and appears in every tab. The ten curated cars keep the same totals and Monte Carlo ranges. Its new sources are in the register as Pending approval. | `test_an_added_car_joins_every_view_and_can_be_removed`, `test_adding_a_car_never_changes_a_curated_cars_result` | — |
| A downloaded card dropped back in goes straight to the check, which refuses a duplicate name and links back to the step to fix. Removing the car takes it out of every view; the audit log keeps the record. Read-only mode refuses adding and removing but still allows checking. | browser test, `test_adding_and_removing_cars_follow_the_edit_rules` | — |

## UI verification (features.md §12.2)

- Loading, empty, error and stale states: Overview without a Monte Carlo run shows an empty state with a run action; a changed version marks the Monte Carlo result stale; API failures render an error with code and retry (component examples at `#/components`).
- Study context stays visible on every page: study and scenario switchers in the top bar, and chips for product system, functional unit, boundary, geography, grid edition and method/version under it; drawers open below it.
- Filters are one shared state in the URL and apply to Inventory, Results and Provenance.
- Every result chart has a Chart/Table switch and drill-down, including the supply-chain network.
- The network's particle flow is the only continuous animation: "Pause flow" stops it (aria-pressed), and it never runs under `prefers-reduced-motion`. Hover or keyboard focus lights a node's path to the gate; hover cards avoid covering other nodes.
- New studies and imports run in native dialogs with a visible step indicator; nothing is stored until the review step (wizard) or the upload button (import).
- Provenance uses colour plus texture plus a code (IP solid, IA hatched, GP dotted, SYN cross-hatched); statuses are stamps with glyph, border style and word. Token contrast is tested (text ≥ 4.5:1, marks ≥ 3:1).
- The Cars section keeps its settings and selection in the URL, gives every chart a table view, uses marker shape and line style where colour is not needed, and passes the same accessibility checks on all four tabs; the phase colours and the sequential ramp were validated for colour-vision deficiency in both themes.
- Layout checked at 1920×1080, 1600×1000, 1440×900, 1280×720 and 390×844 without horizontal page overflow (the network scrolls inside its own frame only when a scenario has more columns than fit); keyboard reaches the skip link first; accessibility basics (names, labels, unique ids, one h1) pass on every section.

## Release checklist v1.0.0 (agents.md §10)

| Check | Evidence |
|---|---|
| Describes itself as an India-adjusted LCA workbench, not an EV infrastructure terminal | Page title, Overview header and README; no charging or fleet features |
| Product system, functional unit, boundary, method and scenario are obvious | Top bar and context chips on every page (screenshots 01, 15) |
| One complete case study runs end to end | Browser journeys A–E (`tests/e2e`), 19 browser tests passed |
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
- Cars figures are screening estimates: component masses come from templates, one assembly figure is used for every maker, and no battery replacement is assumed (methodology §10).
- Publishing the release to GitHub needs push access to the repository (see README, "Release").
