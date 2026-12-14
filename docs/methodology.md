# Methodology

HaritVahan computes an India-adjusted, cradle-to-gate greenhouse-gas result (GWP100, IPCC AR6) for electric-vehicle battery packs and electric powertrains, and shows how much of that result rests on Indian, adapted and global data. This document states the goal and scope, the calculation, the India adaptations, the uncertainty treatment, the validation, the assumptions and the limitations. Every number quoted here comes from `data/reference/` and is traceable through `docs/source-register.md`.

A separate Cars section (§10, ADR-0014) compares ten popular cars sold in India from cradle to grave, as screening estimates.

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

### 3.3 Indian materials and the Made-in-India pathway (ADR-0016)

**Pack parts made from Indian metal, in every scenario.** Pack steel and stainless parts are bought from Indian suppliers (freight leg X26), so they use Indian factors. They are Indian Adapted, because their quantities still come from BatPaC/GREET automotive proportions.

- Steel: 2.54 kgCO₂/kg, the national crude-steel average for FY 2023-24 (Ministry of Steel).
- Stainless steel: 2.33 kgCO₂e/kg from Jindal Stainless's FY 2024-25 inventory (Scope 1, location-based Scope 2 and upstream Scope 3). Its range runs from Scope 1 + 2 alone (1.85) to the global average (7.0), because the Scope 3 categories are not itemised.

**Indian primary aluminium.** `EF-AL-IN` comes from the baselines notified under the Carbon Credit Trading Scheme (GHG Emission Intensity Target Rules 2025, Schedule Table 1, FY 2023-24). It adds two terms:

- the production-weighted mean of all eight smelters: 16.20 tCO₂e/t, within a plant range of 13.89–20.55;
- the production-weighted mean of all five refineries (0.985 t per t alumina) × 1.9474 t alumina per t metal (NALCO's statutory environmental statement): 1.92.

The total is 18.12 kgCO₂e/kg. The scheme's boundary is gate to gate, so bauxite mining and the coke, pitch, aluminium fluoride, caustic soda and fuel supply chains are outside it, and the factor is a lower bound.

**Indian LFP cathode material.** `EF-LFP-CAM-IN` comes from Verma et al. (2026), an India-specific LCA of cathode material made from imported precursors on the Indian grid: 27.6 kgCO₂e per kWh of pack. That is divided by 1.999 kg of cathode material per kWh, the iron-limited stoichiometric mass from the study's 1.0118 kg of Fe₂O₃, to give 13.81 kgCO₂e/kg. The Li₂CO₃ and DAP bases would give 13.61 and 13.32. The factor is static: it does not follow the scenario's CEA edition.

**The Made-in-India pathway.** The setting `material_sourcing = INDIA_LOCALISED` needs `cell_origin = DOMESTIC_INDIA`. It swaps three imported cell materials for India-made ones with identical quantities:

- cathode material: X06 becomes X27;
- aluminium foil: X09 becomes X28;
- aluminium can: X12 becomes X29.

The freight splits into three legs: X30 by sea and X31 by road for the still-imported materials, and X32 by road for the Indian ones (assumption A8). Graphite, copper foil, electrolyte, separator and binders stay imported until Indian product footprints exist. India's LFP cathode plants are at pilot or announced scale (IISD 2024), so this is a forward-looking pathway, not today's typical pack. The NMC811 variant has no India-made alternatives yet and warns if the setting is chosen.

### 3.4 Chemistry

LFP (case study, EES 2025 cell design scaled with BatPaC pack ratios) and NMC811 (variant with BatPaC/GREET composition). Chemistries are separate studies; the comparison warns when chemistries differ and blocks when functional unit, boundary or method differ.

### 3.5 Freight

Sea freight uses GLEC v3.1 container factors per TEU-km divided by the assumed cargo per TEU; road freight uses an Indian heavy-duty diesel truck factor (India GHG Platform 2015) divided by the assumed payload. Distances and loads are assumptions A1–A6 and A8 below. Rail has no traceable Indian factor yet, so choosing rail marks the road legs unresolved (excluded with a warning) instead of inventing a value.

### 3.6 Recycled content and end of life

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

**Second lens: emission-factor origin (ADR-0016).** The same positive contributions are also grouped by the class of the emission-factor component alone: its own class, otherwise its factor's provenance hint, otherwise Global Proxy. User assumptions count as Global Proxy. This lens answers "how much of the footprint is computed with Indian emission data?". It is reported beside the inventory shares above and never instead of them, because those need Indian evidence for the quantity as well.

| LFP scenario | Total | Inventory classes (IP / IA / GP) | Emission-factor origin (IP / IA / GP) |
|---|---:|---|---|
| Baseline, imported cells | 88.45 | 0% / 4.3% / 95.7% | 4.3% / 0% / 95.7% |
| Domestic cells | 100.02 | 0% / 34.7% / 65.3% | 34.6% / 0.1% / 65.3% |
| Made in India | 115.92 | 0% / 68.0% / 32.0% | 45.4% / 22.7% / 32.0% |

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
| A8 | Road distance, Indian cell-material suppliers (Odisha and Chhattisgarh smelters, cathode plants) to a Tamil Nadu cell plant | 1,500 km | 600–2,000 km |

Scenario-level assumptions (for example the illustrative 0.2 kgCO₂e/kWh low-carbon site factor, or 20% recycled aluminium and steel) are labelled as assumptions with an owner and a confidence level in each scenario record.

## 8. Limitations

- In the imported-cell baseline most of the footprint is made in China and stays Global Proxy (95.7%); only the India-located steps can carry Indian data. No exchange is Indian Primary yet, because none has an Indian quantity as well as an Indian factor. The first targets are an Indian pack teardown bill of materials, metered cell-plant energy, and product footprints from Indian graphite, electrolyte and foil makers (see the Provenance page's replacement plan).
- The Indian aluminium and cathode factors are lower bounds or static values: CCTS intensities are gate to gate, and the cathode factor does not follow the scenario's grid edition.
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

<a id="cars"></a>

## 10. Cars: a screening comparison of ten popular cars (ADR-0014)

**Statement.** These are screening estimates built from public specifications, independent road tests and generic component templates. They are not manufacturer LCAs and are not verified results for these models.

**Cars.** There are five battery-electric cars from five brands, chosen by FY2026 and calendar-2026 sales. They are compared with the best-selling petrol car, diesel car and CNG car, and with the two best-selling strong hybrids of FY2026. Sales figures only choose the cars.

**Unit and boundary.** The unit is g CO₂e per km, averaged over the car's lifetime distance (default 1,50,000 km at 12,000 km a year). The lifetime total per car is also reported.

| Phase | Method | Main sources |
|---|---|---|
| Battery | kWh × HaritVahan's own pack result: LFP 88.5 and NMC811 96.3 kg CO₂e/kWh, with their Monte Carlo ranges and a car-pack overhead of 0.95–1.25 in the uncertainty runs. Hybrid packs are counted by mass: NiMH at 8 kg CO₂e/kg, and Li-ion at the pack factor × 1.5 for small-pack overhead. | Core engine, SRC-HV-VEHICLE-ASSUMPTIONS |
| Rest of production | Components from generic templates: electric drive unit, high-voltage kit, engine, gearbox or e-axle, power control unit, fuel and exhaust system, body, chassis, wheels, glazing, interior, electrical system and climate control. The powertrain parts are sized from each car's specification and the body takes the rest of the kerb weight, split by fixed shares. Each part's materials are multiplied by material factors, for example Indian steel 2.54 and aluminium 7.75 kg CO₂e/kg at a 50% recycled share. Assembly is Maruti Suzuki's reported Scope 1+2 per vehicle (337 kg CO₂e) applied to every car. | SRC-MOS-STEEL-2024, SRC-IAI-2023, SRC-MARUTI-BRSR-FY25, ICCT material split |
| Driving | Fuel is counted well to wheel: IPCC 2006 combustion CO₂, CH₄ and N₂O, plus fuel supply (19.3 g/MJ for petrol and diesel, 15 g/MJ for CNG). Petrol is E20, with ethanol at 40 g/MJ over its life cycle, giving 2.56 kg CO₂e per litre. Electric cars use real-world kWh per km ÷ 0.88 charging efficiency × the grid factor at the plug. | SRC-IPCC-2006-V2-CH3, SRC-PIB-EBP-2026, SRC-RSC-JEC-UPSTREAM, road tests |
| Maintenance | Four tyres every 50,000 km after the first set, a 12 V battery every 4 years, engine oil every 10,000 km, and coolant and brake fluid. | SRC-HV-VEHICLE-ASSUMPTIONS |
| End of life (separate) | Recyclability index = 10 × mass recovered as material ÷ kerb mass. Recovery rates reflect Indian practice: steel 95%, aluminium 90%, copper 85%, plastics 15%, glass 20%, and the traction battery 90% (the BWMR minimum). Energy recovery does not count. A credit for steel and aluminium net scrap at (primary − secondary) factors is shown beside the totals and never subtracted. | SRC-ICCT-ELV-2026, BWMR 2022 |

**Electricity at the plug.** There are three settings:

- **Today:** 0.889 kg CO₂e/kWh. This is the workbench's delivered-electricity model: CEA v22 0.675 grossed up for 17.7% transmission and distribution losses, plus CH₄, N₂O and the upstream fuel chain.
- **Decarbonising:** 0.721 kg CO₂e/kWh. This is today's factor falling 3.4% a year (IEA forecast to 2030, extended as an assumption), averaged over 12.5 years.
- **Rooftop solar:** 0.041 kg CO₂e/kWh, the IPCC AR5 median for rooftop PV.

**Real-world consumption.** Where both exist, the model takes the mean of an independent instrumented test and the owner-reported average. Otherwise it uses the single measurement. Failing both, it divides the claimed figure by the other electric cars' average claimed-to-real ratio (1.39, range 1.13–1.59).

**Uncertainty.** There are 10,000 triangular draws (seed 20261216), with ranges taken from the source locators. The draws are shared across cars, so every pair of an electric car and another car has a probability that the electric car is lower.

**Results.** These are for today's grid over 1,50,000 km unless stated, in g CO₂e/km. The 90% range covers 5% to 95% of the runs.

| Car | Powertrain | Battery | Production | Driving | Maintenance | Total, today's grid (90% range) | Decarbonising grid | Rooftop solar | Lifetime, today | Recyclability |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| MG Windsor EV | Battery electric, 38 kWh | 22 | 30 | 130 | 2 | **185** (176–216) | 160 | 61 | 27.7 t | 7.8/10 |
| Tata Nexon EV | Battery electric, 45 kWh | 27 | 27 | 140 | 2 | **196** (184–211) | 169 | 62 | 29.4 t | 7.9/10 |
| Maruti Suzuki e Vitara | Battery electric, 61 kWh | 36 | 34 | 153 | 2 | **225** (213–245) | 196 | 79 | 33.8 t | 7.9/10 |
| Mahindra XEV 9e | Battery electric, 59 kWh | 35 | 40 | 175 | 2 | **252** (230–268) | 219 | 85 | 37.8 t | 7.9/10 |
| VinFast VF 6 | Battery electric, 59.6 kWh | 35 | 37 | 179 | 2 | **253** (226–276) | 220 | 82 | 38.0 t | 7.9/10 |
| Toyota Urban Cruiser Hyryder | Strong hybrid, 0.6 kWh | 1 | 32 | 119 | 2 | **153** (145–164) | 153 | 153 | 22.9 t | 7.7/10 |
| Toyota Innova Hycross | Strong hybrid, 1.6 kWh | 2 | 45 | 149 | 2 | **198** (185–231) | 198 | 198 | 29.7 t | 7.7/10 |
| Maruti Suzuki Swift | Petrol | 0 | 23 | 131 | 2 | **155** (144–191) | 155 | 155 | 23.3 t | 7.7/10 |
| Maruti Suzuki Ertiga | CNG | 0 | 30 | 158 | 2 | **189** (178–206) | 189 | 189 | 28.4 t | 7.7/10 |
| Mahindra Scorpio-N | Diesel | 0 | 44 | 287 | 2 | **334** (294–402) | 334 | 334 | 50.1 t | 7.7/10 |

**Payback.** This table gives the break-even distance on the central estimate and the share of runs in which the electric car is lower (today's grid, 1,50,000 km). "No payback" means the lines do not cross within 6,00,000 km.

| Electric car | Toyota Urban Cruiser Hyryder | Toyota Innova Hycross | Maruti Suzuki Swift | Maruti Suzuki Ertiga | Mahindra Scorpio-N |
|---|---:|---:|---:|---:|---:|
| MG Windsor EV | no payback, 0% | 45,000 km, 73% | no payback, 7% | 1,24,000 km, 46% | 8,000 km, 100% |
| Tata Nexon EV | no payback, 0% | 1,15,000 km, 66% | no payback, 3% | 2,05,000 km, 30% | 10,000 km, 100% |
| Maruti Suzuki e Vitara | no payback, 0% | no payback, 9% | no payback, 0% | no payback, 0% | 29,000 km, 100% |
| Mahindra XEV 9e | no payback, 0% | no payback, 1% | no payback, 0% | no payback, 0% | 41,000 km, 100% |
| VinFast VF 6 | no payback, 0% | no payback, 2% | no payback, 0% | no payback, 0% | 39,000 km, 100% |

**What the results say.**

- On today's grid, the most efficient strong hybrid and the petrol hatchback are lower than every electric car here. Every electric car pays back its battery against the diesel SUV within 41,000 km.
- The grid decides the comparison. On rooftop solar, all five electric cars are below every other car.
- Production is about 29% of an electric car's lifetime emissions, and the battery alone about 14%.
- Recyclability indices are close: 7.8–7.9 for the electric cars and 7.7 for the others. Steel, aluminium and the traction battery are recovered well, while plastics, glass, textiles and rare-earth magnets are mostly lost.

**Checks.** Each check runs on every calculation:

- **CAR-COMPOSITION:** the Swift's material split falls within corridors around ICCT's average Indian hatchback (steel 62.7% against 71.8%, aluminium 11.5% against 6.1%).
- **CAR-GLIDER:** the body and interior take 50–90% of the kerb mass left once the powertrain is removed.
- **CAR-RECONCILE:** the phases and the component network add up to each car's total.

**Limitations.**

- Component masses come from generic templates, not teardowns.
- The MG Windsor's kerb weight is taken from its Chinese sister model.
- One assembly figure is used for every maker. This overstates Toyota, which reports 100% renewable electricity.
- No battery replacement is assumed.
- Tyre and brake particles, roads and chargers, and impact categories other than GWP100 are excluded.
- The decarbonising rate after 2030 is an assumption.
- Every value is traceable through `data/reference/vehicles.json` to the [source register](source-register.md). Values from the team's assumptions register are flagged ASSUMPTION.

<a id="added-cars"></a>
**Adding a car (ADR-0015).** Anyone can add a car to the comparison from the Cars section ("Add a car") or the API (`POST /api/v1/vehicles`). A car card gives the car, the documents its figures come from, and each figure with its unit and where in the source it appears. The card is turned into the same kind of recipe as a curated car:

- **Provenance.** The kind of document sets the class. The maker's Indian page and an independent Indian road test are Indian Primary, an Indian listing or owner reports Indian Adapted, and an overseas source or sister model Global Proxy. New sources are stored as PENDING_APPROVAL.
- **Generic parts.** Tyres, fluids, the gearbox or driveline, a hybrid's power electronics and its battery mass come from the assumptions register.
- **Real-world use.** The mean of up to two measurements is used. With none, the claimed figure is divided by the curated cars' claimed-to-real ratio, 1.39 for electric cars and 1.27 for hybrids and combustion cars, and flagged ASSUMPTION.
- **Checks.** Plausible ranges, a unique name and the CAR-GLIDER body share (50–90%) are checked before saving. `POST /api/v1/vehicles/check` previews the result without storing anything.

Added cars are kept in the workbench database, outside the reference data, and are marked "Added" on the page. Each draws its Monte Carlo inputs from its own random stream, so adding or removing a car never changes a curated car's result. To make an added car permanent, export its card (`GET /api/v1/vehicles/{id}/card`) and move its sources and entry into `sources.json` and `vehicles.json`.

