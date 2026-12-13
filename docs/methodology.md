# Methodology

HaritVahan computes an India-adjusted, cradle-to-gate greenhouse-gas result (GWP100, IPCC AR6) for electric-vehicle battery packs and electric powertrains, and shows how much of that result rests on Indian, adapted and global data. This document states the goal and scope, the calculation, the India adaptations, the uncertainty treatment, the validation, the assumptions and the limitations. Every number quoted here comes from `data/reference/` and is traceable through `docs/source-register.md`.

**Data integrity statement.** This is a *blended* framework. It is not a wholly Indian-primary database, and no result is presented as verified for a specific commercial vehicle unless that data is secured.

## 1. Goal and scope

| Item | Choice |
|---|---|
| Product systems | (A) Li-ion battery pack for an e-2W/3W, LFP case study and NMC811 variant; (B) electric powertrain of one representative e-2W (motor, controller, charger, DC-DC converter), modelled in the schema with **synthetic** placeholders only. |
| Functional unit | A: 1 kWh of nominal battery-pack energy. B: one representative powertrain, plus a separate per-kg figure where product mass is declared. Battery-pack and powertrain results are never compared; the API and the UI block it. |
| Boundary | Cradle-to-gate: raw-material extraction, material processing, cell and component manufacture, pack/powertrain assembly, inbound logistics to the stated factory gate (pack-assembly plant gate, Tamil Nadu EV cluster, Hosur/Krishnagiri; an assumption). Use phase, maintenance and charging infrastructure are excluded. |
| End of life | Separate extension with BWMR 2022 recovery targets, reported beside the core total and never added to it. |
| Impact method | GWP100 in kg CO₂e with IPCC AR6 WG1 Table 7.15 factors (CO₂ 1; CH₄ fossil 29.8; CH₄ non-fossil 27.0; N₂O 273). |
| Cut-off | Flows below about 1% of product mass **and** of GHG may be excluded where evidence supports it; every exclusion is logged with a reason and evidence and appears in exports. |

Raw-material extraction is represented inside aggregated cradle-to-gate material datasets; the stage is shown with a note instead of a silent zero.

## 2. Inventory and calculation

The inventory is a list of canonical exchanges (see `docs/data-dictionary.md`). Each exchange stores its stage, flow, quantity per functional unit (original value and unit kept beside the canonical value), geography, reference year, sources, provenance class, adaptation note or proxy reason, pedigree scores, uncertainty specification, licence note and limitations.

The deterministic result for scenario *s* is

> GHG<sub>s</sub> = Σ<sub>i</sub> A<sub>i,s</sub> × EF<sub>i,s</sub>

where A is the quantity of exchange *i* per functional unit and EF its characterised factor. Factors are built from components (for example delivered CO₂, grid CH₄, grid N₂O and upstream uplift for electricity), each with its own gas, characterisation basis, source and provenance class. The engine (`lca_core/calculation/engine.py`, "haritvahan-native-engine" 1.0.0, behind the `LcaCalculationAdapter` interface) returns contributions by exchange, stage, material, component group, flow category, scope level, gas, data status, characterisation basis and provenance class. Contributions must reconcile to the total within 1e-9 or the calculation fails.

Rules that keep the number honest:

- An unresolved exchange (no traceable factor or quantity) is excluded with a warning and listed; it is **never** counted as zero.
- A unit mismatch between a quantity and its factor denominator is an error, not a silent conversion. TEU-km is never converted to tonne-km by a unit rule.
- The EOL extension cannot change the core total.
- Each calculation is saved as an immutable run with its input hash (SHA-256 of the resolved inventory, factors, parameters and settings), engine version and method version. Same inputs give the same run.

## 3. India adaptation

### 3.1 Electricity

| Choice | Value | Source |
|---|---|---|
| CEA v22.0, FY 2025-26 (base) | 0.675 tCO₂/MWh, generation side | SRC-CEA-V22 |
| CEA v21.0, FY 2024-25 (sensitivity) | 0.710 tCO₂/MWh | SRC-CEA-V21 |
| CEA v20.0, FY 2023-24 (sensitivity) | 0.727 tCO₂/MWh | SRC-CEA-V20 |
| Conservative, excluding renewables | **Blocked**: the abstract's approximate value is not shipped until verified against the CEA workbook | — |
| User low-carbon site | User input in kgCO₂e/kWh, requires a written justification, labelled as a user assumption everywhere | user |

1 tCO₂/MWh equals 1 kgCO₂/kWh; the conversion is tested so the factor is never multiplied or divided by 1,000 by mistake.

CEA factors are CO₂-only and generation-side, so three corrections are applied:

1. **Delivered electricity:** EF<sub>delivered</sub> = EF<sub>generation</sub> / (1 − L). Default L = 17.7% (all-India T&D losses FY 2022-23, CEA via RBI). Alternatives: transmission losses only for an HV-connected plant (3.55%, FY 2023-24) and no adjustment (generation basis, shown only for comparison).
2. **Grid CH₄ and N₂O:** IPCC 2006 Tier-1 ratios for coal combustion in energy industries (1 kg CH₄/TJ, 1.5 kg N₂O/TJ against 96,100 kg CO₂/TJ), characterised with AR6 GWPs.
3. **Upstream fuel chain:** +7.89% of direct emissions (pulverised coal, IPCC AR5 WG3 Annex III medians). The uplift excludes stack CH₄/N₂O, which are already counted, so nothing is double counted.

Imported cells use the China national-average factor 0.5366 kgCO₂/kWh (MEE/NBS 2022) as published for consumption-side accounting, with the same CH₄/N₂O and upstream adders and no extra T&D gross-up (flagged for verification).

The delivered CO₂ component is Indian Primary; CH₄/N₂O ratios are Indian Adapted; the upstream uplift is a Global Proxy. The provenance share is computed at component level (section 5), so an "adapted" electricity exchange still shows its global-proxy upstream share honestly.

### 3.2 Cell origin

Two scenarios are always distinguished: imported cells (manufactured on the China grid, shipped by sea to Chennai, then by road) and domestic cell manufacture on the selected CEA factor. The pack is assembled in India in both; "Indian pack" never implies "Indian cells". Cell production energy is 37.5 kWh per kWh of cell capacity (Degen et al. 2023 LFP factory model, triangular 30–37.5–55), modelled as electricity.

### 3.3 Chemistry

LFP (case study, EES 2025 cell design scaled with BatPaC pack ratios) and NMC811 (variant with BatPaC/GREET composition). Chemistries are separate studies; the comparison warns when chemistries differ and blocks when functional unit, boundary or method differ.

### 3.4 Freight

Sea freight uses GLEC v3.1 container factors per TEU-km divided by the assumed cargo per TEU; road freight uses an Indian heavy-duty diesel truck factor (India GHG Platform 2015) divided by the assumed payload. Distances and loads are assumptions A1–A6 below. Rail has no traceable Indian factor yet, so choosing rail marks the road legs unresolved (excluded with a warning) instead of inventing a value.

### 3.5 Recycled content and end of life

Recycled aluminium and steel shares are scenario parameters that change the inventory (primary/secondary factor mix). End of life uses avoided burden with net-scrap correction (EN 15804 Module D style): recycling process emissions of 7.5% of the cradle-to-gate result (range 5–10%, Gutsch and Leker 2024) and credits for aluminium (primary minus 0.7 kgCO₂e/kg secondary) and steel (2.34 BF-BOF minus 0.69 scrap-EAF, CO₂ only) at the BWMR recovery target (70%, 80% or 90%). Copper, active materials and stainless steel are not credited because no open secondary factor was found; they are listed as not credited.

## 4. Uncertainty

- **Pedigree matrix** (ecoinvent v3, Weidema et al. 2013): reliability, completeness, temporal, geographical and technological scores (1 best, 5 worst) add variance in log space: σ²<sub>ln</sub> = basic variance + Σ V(indicator, score). Basic variance is 0.0006 for materials, energy and factors and 0.12 for transport. The geographical score follows the provenance class for India-located processes (Indian Primary 1, Indian Adapted 2, Global Proxy 4, or 5 when no regional data exists).
- **Ranges:** where evidence gives bounds rather than a pedigree, triangular or uniform ranges are used with a written justification. Inputs with no evidence-backed distribution are marked *not quantified* and held fixed; the import rules reject a pedigree-based distribution that has no scores.
- **Monte Carlo:** 10,000 runs by default, seed 20261216, NumPy PCG64. Each factor component is sampled once per run and shared by every exchange that uses it. The result reports mean, median, 2.5/5/25/75/95/97.5th percentiles, standard deviation, coefficient of variation and the cell-level interval.
- **Sensitivity:** Spearman rank correlation between each sampled input and the total; the share of variance is ρ²/Σρ² (an approximation).
- Within-scenario uncertainty is always shown separately from the spread between named scenarios; the two are never merged.

## 5. Provenance classes and shares

| Class | Meaning | Required evidence |
|---|---|---|
| Indian Primary (IP) | A traceable Indian measurement or dataset directly supports the exchange. | Indian source for both the quantity and the factor. |
| Indian Adapted (IA) | A global or secondary value adjusted with a documented Indian parameter. | Adaptation method, Indian parameters, equation and references; original value retained. |
| Global Proxy (GP) | A global value used because no defensible Indian replacement exists yet. | Reason, and the future Indian data that would replace it. |

No exchange is assigned Indian Primary by default; Indian Adapted requires an adaptation note and references; Global Proxy requires a reason and a future data target. Synthetic records are a separate status and are labelled everywhere.

**Share method.** Share(class) = Σ positive characterised contributions attributed to the class ÷ Σ positive contributions in the core boundary. Attribution is at factor-component level: the effective class of a component is the least India-specific of the exchange class and the component class. Credits never enter the denominator. Row counts are never used.

## 6. Validation

Automated checks run on every study version and scenario (`lca_core/validation/checks.py`): units and dimensions; non-negative quantities and duplicates; mass balance against declared cell and pack masses (±2%); provenance completeness; unresolved exchanges; cut-off compliance; grid-factor direction (±10%); monotonicity for distance, recycled content and graphite route; electricity accounting; characterisation-basis families; synthetic share; source freshness and licences; plausibility corridors; reconciliation; EOL separation; benchmark reproduction; and a regression check against golden fixtures for unmodified seeded studies.

**Benchmark reproduction.** The EES 2025 LFP prismatic cell (Germany, 75/25 graphite, 71.2 kgCO₂e/kWh cell) is reproduced by running the case study at cell scope with the German grid (0.471 kgCO₂e/kWh) and the same graphite blend. Anode composite (+0.1%), cathode composite (−1.2%) and the derived remainder (−0.8%) reproduce; cell production energy explains the +10.5% gap (17.7 vs 9.8 kgCO₂e/kWh: this model uses 37.5 kWh/kWh from Degen et al. 2023). Inputs are not tuned to close the gap.

**Plausibility corridors** (secondary smoke checks, not calibration targets): LFP cell 54–69 (Peiseler 2024) and 31–71 (abstract compilation); NMC811 cell 59–115. The LFP baseline cell-level subtotal (82.8) sits above both LFP corridors; the check reports it as *explained, not adjusted*: the largest cell-level driver is cell manufacturing energy on coal-heavy grids. A cell value is never compared with a pack total.

<a id="assumptions"></a>

## 7. Assumptions

| ID | Assumption | Value | Range |
|---|---|---|---|
| A1 | Sea distance, Shenzhen/Ningbo to Chennai | 6,000 km | 5,500–7,100 km |
| A2 | Road distance, Chennai port to the Hosur/Krishnagiri EV cluster | 300 km | 250–400 km |
| A3 | Road distance, domestic pack-component suppliers to the pack plant | 500 km | 200–1,200 km |
| A4 | Road distance, Indian cell plant to the pack plant in the same cluster | 100 km | 30–300 km |
| A5 | Average heavy-duty truck payload | 10 t | 7–16 t |
| A6 | Average cargo per TEU | 10 t | 7–14 t |
| A7 | e-2W/3W packs are modelled without liquid coolant (BatPaC glycol excluded as a representative-system choice; logged as a design exclusion) | — | — |

Scenario-level assumptions (for example the illustrative 0.2 kgCO₂e/kWh low-carbon site factor, or 20% recycled aluminium and steel) are labelled as assumptions with an owner and a confidence level in each scenario record.

## 8. Limitations

- Most material factors are global supply-chain averages (Global Proxy); Indian cathode, anode, foil and cell-plant data are the first replacement targets (see the Provenance page's replacement plan).
- Pack-assembly electricity (X20) has no traceable open value for e-2W/3W packs; it is unresolved and excluded with a warning. First data target: metered assembly-line energy from an Indian pack assembler.
- The powertrain study is synthetic and exists only to exercise the schema, the per-kg reporting and the pack-versus-powertrain block.
- The China grid factor is used as published, without a T&D gross-up; it is flagged for verification.
- Corridors come partly from a secondary compilation and must be replaced by systematically reviewed primary literature before strong comparative claims.
- Literature CO₂e factors were reported under different GWP sets and are not re-characterised; the characterisation-basis check reports the mix.
- The ecoinvent licence route described in the abstract was not used; the workflow runs on open data and published studies, which the brief allows. A Brightway adapter slot exists for licensed databases (ADR-0004).

## 9. Software and AI disclosure

**AI tools.** The code, tests, documentation and finale deck in this repository were produced with Claude (Anthropic), an AI assistant, working from the team's Round 1 abstract, `agents.md` and `features.md`. Research compilation (locating sources and reading values from them) was AI-assisted too. Every numeric value carries a source locator so a person can re-verify it, and the deterministic engine, not any AI component, produces every result. The narrative summary is filled from templates with citations; no language model runs inside the application.

**Third-party software** (exact versions are pinned in `requirements.txt`, `requirements-dev.txt` and `apps/web/package-lock.json`):

| Software | Role | Licence |
|---|---|---|
| Starlette 1.7.0, uvicorn 0.54.0 | API framework and server | BSD-3-Clause |
| Pydantic 2.13.5 | Request and domain models | MIT |
| NumPy 2.5.3 | Monte Carlo sampling and statistics | BSD-3-Clause (with bundled MIT, 0BSD, Zlib parts) |
| openpyxl 3.1.5 | Excel export | MIT |
| ReportLab 5.0.1 | PDF report | BSD |
| Jinja2 3.1.6 | HTML report templates | BSD-3-Clause |
| python-multipart 0.0.32 | File uploads | Apache-2.0 |
| React 19.2.8, react-dom 19.2.8 | Workbench UI | MIT |
| TypeScript 6.0.3 | Type checking | Apache-2.0 |
| esbuild 0.28.2, tsx 4.23.12 | Build and front-end tests | MIT |
| pytest 9.1.1, jsonschema 4.26.0 | Tests and contract checks | MIT |
| Playwright 1.63.0 | Browser tests | Apache-2.0 |
| pptxgenjs 4.0.1 (with JSZip 3.10.1) | Building the finale deck only | MIT (JSZip used under MIT) |
| Fira Sans, Bitter, Noto Sans Devanagari | Bundled interface fonts | SIL Open Font License 1.1 (texts in `apps/web/public/fonts/`) |

**External datasets.** No licensed LCA database (such as ecoinvent) was used. Every dataset and publication the model draws on is listed, with its licence and access method, in the [source register](source-register.md). Licence-restricted documents are cited by locator and never redistributed.
