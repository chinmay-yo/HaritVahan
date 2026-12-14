# HaritVahan <span lang="hi">हरित वाहन</span>: product overview

HaritVahan ("green vehicle" in Hindi) is an **India-adjusted, auditable life-cycle assessment (LCA) workbench for electric-vehicle battery packs and electric powertrains**. It also includes a cradle-to-grave comparison of popular cars sold in India.

It answers three questions together:

- How much greenhouse gas does making this battery pack emit?
- How does that change under Indian conditions?
- How far can you trust the number?

Every input traces to a source document with a page or table locator. Every result shows what share of it rests on Indian data and what share on global proxies. Every calculation can be rerun and gives the same answer.

| | |
|---|---|
| **What it is** | A web workbench (Python engine and API, React interface) that runs in one container |
| **Built for** | Challenge 2 "Green Auto India", EV Infra & Green Mobility AI Challenge (MHI / ICAT), Techfest 2026-27 |
| **Team** | Team HaritVahan, IIIT Nagpur (Team ID EV-C3F43208A263) |
| **Headline result** | 90.1 kg CO₂e per kWh for an LFP e-2W/3W battery pack assembled in India, cradle to gate (90% range 85.3–99.0) |
| **Code** | [github.com/chinmay-yo/HaritVahan](https://github.com/chinmay-yo/HaritVahan); container image 1.2.0 |
| **Quality** | 251 automated tests, all passing in continuous integration |

---

## 1. The problem

A battery pack's carbon footprint is usually quoted as one number from a global database. For India that number is weak in three ways.

**It ignores Indian conditions.**

- **The grid:** India's grid emission factor (CEA v22.0: 0.675 t CO₂/MWh for FY 2025-26, down 12.8% from FY 2013-14) differs from global averages, and it changes with every edition of the CEA database.
- **Where cells are made:** most Li-ion cells used in India are still imported, so a pack "made in India" usually carries the footprint of another country's grid.
- **Freight and rules:** shipping from Chinese ports, and producer responsibility for recycling under the Battery Waste Management Rules 2022, also change what "India-specific" means for a battery.

**It hides where the data came from.** A result built on global proxies looks just as confident as one built on Indian measurements.

**It cannot be checked.** Without sources, locators, uncertainty ranges and validation, a reviewer cannot challenge the number or reproduce it.

Published work shows why this matters. ICCT (2021) found a battery-electric car in India emits 19–34% less over its life than a petrol car, against 66–69% less in Europe. A review of six Indian car LCAs by ICCT and IIT Roorkee found that three variables, grid intensity among them, explain about three-quarters of the differences between studies. An ITF-OECD Indian case study puts up to 37% of a battery-electric car's life-cycle emissions in manufacturing.

## 2. What HaritVahan does

> For a clearly defined battery-pack or electric-powertrain system, HaritVahan lets a user inspect the inventory, see where each input came from, adapt defensible parameters to Indian conditions, calculate GWP100 emissions, compare scenarios, quantify uncertainty, validate plausibility, and export the evidence behind the result.

The product is four building blocks that only make sense together.

| Building block | What it does |
|---|---|
| **Evidence register** | 74 source records holding 354 values, each with a page or table locator, a licence and an access route. The model can only read numbers from the register, by key. |
| **India-adjusted engine** | Calculates GWP100 (IPCC AR6) as the sum of quantity × emission factor. Corrects CEA grid factors to delivered electricity. Runs scenarios for cell origin, chemistry, freight and recycled content. Keeps end of life separate from the core result. |
| **Uncertainty and validation** | Spreads from a pedigree matrix, a 10,000-run Monte Carlo with a fixed seed, and the inputs that drive the spread. 17 automated checks, and a published benchmark reproduced component by component. |
| **Analyst workbench** | Nine sections, an animated supply-chain network, a guided study wizard, drill-down from any number to its source, six export formats, and the cars comparison with "Add a car". |

Three product systems ship with the workbench:

| Product system | Functional unit | Inventory |
|---|---|---|
| LFP battery pack for an e-2W/3W, assembled in India (the case study) | 1 kWh of nominal pack energy | 26 exchanges |
| NMC811 battery pack (chemistry variant) | 1 kWh of nominal pack energy | 23 exchanges |
| e-2W electric powertrain: motor, controller, charger, DC-DC converter | One representative powertrain, plus a per-kg figure | 12 exchanges, **synthetic placeholders** that only exercise the schema |

## 3. What the product found

### 3.1 LFP battery pack

**90.1 kg CO₂e per kWh of nominal pack energy**, cradle to gate, IPCC AR6 GWP100. The Monte Carlo median is 91.7, with 90% of runs between 85.3 and 99.0.

| Scenario | kg CO₂e per kWh | Change vs baseline |
|---|---:|---:|
| **Baseline:** cells imported from China, CEA v22.0, all-India transmission and distribution losses | **90.1** | — |
| Cells made in India on the Indian grid | 101.7 | +12.8% |
| Cells made in India, CEA v21.0 (FY 2024-25) | 103.4 | +14.8% |
| Cells made in India, CEA v20.0 (FY 2023-24) | 104.2 | +15.7% |
| Cells made in India, plant connected at transmission voltage (3.55% losses) | 96.8 | +7.4% |
| Cells made in India, uncorrected CEA factor (shown only to size the corrections) | 93.7 | +3.9% |
| Cells made in India with low-carbon site power, 0.20 kg CO₂e/kWh (a labelled user assumption) | 75.8 | −15.8% |
| Natural instead of synthetic graphite in the anode | 75.4 | −16.3% |
| 20% recycled aluminium and steel | 87.6 | −2.8% |
| End of life at the BWMR 90% recovery target | 90.1, with a net −6.4 credit reported beside it, never subtracted | — |
| Domestic freight by rail | Shown as a gap: no sourced Indian rail factor exists, so the road legs are flagged unresolved and left out (its lower total is not a saving) | — |

What these numbers say:

- **Making cells in India raises the footprint on today's grid.** India's delivered grid factor (0.889 kg CO₂e/kWh after losses, methane, nitrous oxide and the fuel chain) is higher than China's published average (0.537 kg CO₂/kWh). Domestic cell plants cut emissions only when they run on cleaner power.
- **The graphite route matters as much as the grid.** Natural graphite and clean site power each cut about 16%.
- **Three inputs make up 63% of the total, and all three are global proxies:** cell-plant electricity in China (21.8), the graphite anode (20.5) and the LFP cathode (14.4).
- **Data quality is stated, not hidden.** 0% of the baseline rests on Indian Primary data, 0.2% on Indian Adapted and 99.8% on Global Proxy. With cells made in India, the Indian Adapted share rises to 30.6%.
- **Uncertainty is modest and explained.** The coefficient of variation is 4.5%. Cell production energy explains 56% of the variance (Spearman ρ 0.73).
- **The chemistry variant comes out higher.** The NMC811 pack is 97.7 kg CO₂e per kWh.
- **Validation passes with explained warnings.** Of 17 checks, 12 pass, 5 give warnings and none fail. The EES 2025 LFP benchmark is reproduced: anode, cathode and the remaining materials within 1.2%. The 10.5% gap (78.7 against 71.2 kg CO₂e/kWh) is cell production energy, and it is explained, not tuned away.

### 3.2 Ten popular cars, cradle to grave

The same method runs on ten of India's most popular cars:

- five battery-electric cars from five brands;
- the two best-selling strong hybrids;
- the best-selling petrol, diesel and CNG cars.

Each car is followed from making its parts and battery to driving 1,50,000 km and servicing it. At the end of its life it gets a recyclability index out of 10.

| Car | Powertrain | g CO₂e/km, today's grid (90% of runs) | On rooftop solar | Recyclability |
|---|---|---:|---:|---:|
| MG Windsor EV | Battery electric | 185 (176–216) | 61 | 7.8/10 |
| Tata Nexon EV | Battery electric | 196 (185–212) | 63 | 7.9/10 |
| Maruti Suzuki e Vitara | Battery electric | 226 (213–245) | 80 | 7.9/10 |
| Mahindra XEV 9e | Battery electric | 252 (231–269) | 85 | 7.9/10 |
| VinFast VF 6 | Battery electric | 254 (227–276) | 83 | 7.9/10 |
| Toyota Urban Cruiser Hyryder | Strong hybrid | 153 (145–164) | same | 7.7/10 |
| Toyota Innova Hycross | Strong hybrid | 198 (185–231) | same | 7.7/10 |
| Maruti Suzuki Swift | Petrol | 155 (144–191) | same | 7.7/10 |
| Maruti Suzuki Ertiga | CNG | 189 (178–206) | same | 7.7/10 |
| Mahindra Scorpio-N | Diesel | 334 (294–402) | same | 7.7/10 |

What these numbers say:

- **The grid decides the comparison.** On today's grid, the strong-hybrid Hyryder and the petrol Swift are lower than every electric car here. On rooftop solar, all five electric cars are far below every other car.
- **Electric cars pay back their battery quickly against big diesel SUVs.** Every one does so against the Scorpio-N within 41,000 km; the Windsor takes about 9,000 km.
- **Production is a large share for electric cars.** It is about 29% of an electric car's lifetime emissions, and the battery alone about 14%.
- **Recyclability is similar across all ten cars, at 7.7–7.9 out of 10.** Steel, aluminium and the traction battery are recovered well; plastics, glass, textiles and rare-earth magnets are mostly lost.
- **These are screening estimates.** They come from public specifications, independent road tests and generic component templates. They are not manufacturer LCAs and are not verified results for these models, and the workbench says so on every view.

## 4. Feature tour

### 4.1 The nine sections

| Section (key) | What you can do |
|---|---|
| **Overview** (1) | See the headline result with its functional unit, boundary and scenario. Below it: the Monte Carlo distribution, the provenance mix in plain words, a compact supply-chain network, the largest contributions, validation tiles, and every scenario plotted against the baseline. |
| **Studies** (2) | Start a study with the five-step wizard (what to assess, name and context, starting data with a live file check, scenarios, review). Open, duplicate and archive studies. Every change is a new immutable version, and every calculation an immutable run. Compare versions and runs; keep reviewer notes and the audit history. |
| **Inventory** (3) | See the supply chain as an animated network in which every exchange adds its own CO₂e and the factory gate equals the total. The exchange table shows original source values, units and an evidence drawer for each row. Data can be imported from CSV or JSON, checked before anything is stored, or entered by hand through the same validation. |
| **Provenance** (4) | Read the provenance class definitions and contribution-weighted shares, and the proxy replacement plan. Browse the source register, the pedigree matrix and the factor library. |
| **Scenarios** (5) | Change electricity (CEA edition, losses, low-carbon site), cell origin, chemistry, freight, recycled content and end of life. Every change is listed before saving; saving creates a new version and shows a before-and-after chart. |
| **Results** (6) | See contributions by stage, exchange, material, flow category and gas. Compare scenarios and studies, with rules that block unlike comparisons. Also: scenario spread, Monte Carlo, sensitivity, and the end-of-life extension shown separately. |
| **Validation** (7) | Run 17 automated checks, each with details and the inputs affected. Reproduce the benchmark on demand, and see where the result sits against plausibility corridors. |
| **Methodology & Export** (8) | Read the boundary diagram, cut-offs, assumptions, limitations, licences and a narrative with citations. Export to PDF, HTML, Excel, CSV, JSON, or a ZIP that reproduces the total. |
| **Cars** (9) | Compare ten popular cars by phase with Monte Carlo ranges, on three electricity settings. See payback curves, a probability grid, each car as a component network, a component heat map, recyclability by material and component, and every input with its source. You can also add any other car. |

### 4.2 Everywhere in the workbench

- **Context always visible.** The product system, functional unit, boundary, geography, grid edition, and method with its version sit under the top bar on every page.
- **Drill-down to the source.** Every number and chart element opens an evidence drawer. From the headline it is four clicks to the source document and its page or table.
- **One search.** Ctrl K finds studies, exchanges, sources, scenarios and benchmarks; keys 1–9 switch sections.
- **Shared filters.** One set of filters applies across Inventory, Results and Provenance.
- **A table behind every chart.** Every chart has a Chart/Table switch, and tables export to CSV.
- **A status strip.** It shows the API state, the run ID, the input hash, and the engine and data-register versions.
- **Two themes.** Paper and Night, both contrast-tested.

### 4.3 Exports that reproduce the result

Every export is built from the saved snapshot, so the files match the screen. The ZIP package holds:

- the complete inputs and results (`package.json`);
- a PDF and an HTML report;
- an Excel workbook;
- CSV files for the inventory, contributions, sources, Monte Carlo, sensitivity and validation.

It also contains `reproduce.py`, a Python script with no dependencies. Running `python reproduce.py package.json` rebuilds the total from the exported inputs and prints **MATCH**.

## 5. Adding a car

"Add a car" on the Cars page brings any other car into the comparison in four steps, with no files to edit:

1. **The car:** the powertrain (electric, strong hybrid, petrol, diesel or CNG), the brand and the model.
2. **Sources:** the pages, brochures or road tests the figures come from. The kind of document sets the provenance class: the maker's Indian page or an Indian road test is Indian Primary, an Indian listing is Indian Adapted, and an overseas source is a Global Proxy.
3. **Figures:** each figure in the unit its source uses (kW, PS or hp; cc or litres), and where in the source it appears. Real-world consumption figures are optional. Without them the claimed figure is divided by the claimed-to-real gap measured on the other cars, and the result is marked as an assumption.
4. **Check and add:** the car's g CO₂e/km, its rank among the others on a dot strip, its phase split and its recyclability, all shown before anything is saved.

What happens after adding:

- **Every view.** The added car joins every view, marked "Added".
- **Pending sources.** Its new sources are stored as Pending approval until someone reviews them.
- **No effect on the curated cars.** The ten curated cars keep exactly the same results, Monte Carlo ranges included.
- **Other routes in.** A car can also be added from a JSON "car card", or through `POST /api/v1/vehicles`.

## 6. How it works

```text
 Source documents ─► Evidence register ─► Reference data ─► Study (versioned) ─► Scenario resolver
 (CEA, IPCC, papers,    74 records,          factors, case       product system,      cell origin, grid,
  specs, road tests)    354 values with      studies, grid,      inventory,           freight, recycled
                        locators             benchmarks          scenarios            content, EOL
                                                                                         │
     Exports ◄── Workbench ◄── API ◄── Validation ◄── Monte Carlo ◄── Calculation engine ◄┘
     6 formats,   9 sections,   59 API   17 checks,    10,000 runs,    Σ quantity × factor,
     reproduce.py drill-down    operations  benchmark   fixed seed      contributions that
                                                                        add up to the total
```

- **The rule that holds it together:** a number cannot enter the model without a source record. The build script reads every value from the register by key, and continuous integration fails if the generated data drifts from the register.
- **Electricity:** the CEA generation-side CO₂ factor is turned into delivered electricity. It is divided by (1 − transmission and distribution losses), then methane, nitrous oxide and the upstream fuel chain are added as separate components, each with its own source and provenance class.
- **Calculation:** each exchange's quantity is multiplied by its factor components. Contributions are summed by stage, exchange, material, gas and provenance class, and must add up to the total within 10⁻⁹. Missing values are excluded and flagged, never counted as zero.
- **Provenance shares** are weighted by contribution at the level of each factor component, not by counting rows.
- **Immutability:** study versions, runs and raw uploads cannot be changed or deleted, which the database enforces. The audit log is append-only. Identical inputs return the same run, identified by its input hash.
- **Architecture:** a modular monolith. The science package (`lca_core`) has no web or storage code. The API (`services/api`) orchestrates and stores. The workbench (`apps/web`) talks only to the versioned API.

## 7. Technologies used

| Layer | Technology | Why we chose it |
|---|---|---|
| Science (domain) | Python 3.13, Pydantic 2.13 (strict models), NumPy 2.5 | Readable scientific code; validation of every model; vectorised Monte Carlo (10,000 runs in well under a second) |
| API | Starlette 1.7, uvicorn 0.54 | A small, fast web framework (ADR-0002); OpenAPI 3.1 document and self-hosted API docs |
| Storage | SQLite with write-ahead logging, plus triggers that block updates and deletes | No database server to run; immutability enforced by the database itself (ADR-0003) |
| Reports | openpyxl (Excel), ReportLab (PDF), Jinja2 (HTML) | Exports built from the saved snapshot |
| Workbench | React 19, TypeScript 6, esbuild, CSS modules, hand-built SVG charts | A typed interface with no chart library or external service; fast builds (ADR-0006) |
| Contracts | JSON Schema (25 schemas), OpenAPI 3.1 | API responses are checked against schemas in tests |
| Testing | pytest, jsonschema, Playwright with Chrome, Node's test runner with tsx | 251 tests: domain, API, contracts, regression, security, performance, browser journeys |
| Delivery | Docker or Podman, GitHub Actions, Vercel and Netlify configurations | One-command runs; continuous integration on every push; a release built from a tag |
| Fonts and design | Fira Sans, Bitter, Noto Sans Devanagari (SIL Open Font License); our own design tokens | The "dyed data" design language: provenance shown as colour plus texture plus a code (ADR-0012) |
| Building the product | Claude (Anthropic), an AI assistant | Used for code, tests, documents, research compilation and the deck. No AI runs inside the application. |

**No licensed LCA database** (such as ecoinvent) is used. Every factor comes from public or published sources: CEA, IPCC, peer-reviewed papers, industry reports, and manufacturers' specifications and road tests. A calculation-adapter slot is ready for Brightway or openLCA with licensed data (ADR-0004).

## 8. Who it helps, and how

| User | How HaritVahan helps |
|---|---|
| **Battery pack makers and EV makers** | Find the hotspots (cell-plant energy, graphite, cathode) and test sourcing choices before committing: natural graphite −16%, clean site power −16%. Learn which supplier data to ask for first. Produce an evidence trail for customers and reviewers. |
| **Cell manufacturers and investors in Indian cell plants** | See that domestic cells on today's grid raise the footprint by 12.8%, and how much clean power changes that. Compare grid editions and plant connection types. |
| **Policymakers and testing agencies (MHI, ICAT and others)** | Get a transparent, common method to compare scenarios: domestic manufacturing, grid editions, recycled content, BWMR recovery targets. The proxy replacement plan doubles as a national data-acquisition plan. |
| **LCA researchers and consultants** | Work with a reproducible, open, extensible model. Import data from CSV or JSON, version every change, and export everything with a script that reproduces the result. |
| **Reviewers and auditors** | Walk from any number to its source in four clicks, read immutable versions and runs with input hashes, and see an append-only audit log and validation findings. |
| **Car buyers, fleet operators and educators** | See when an electric car beats a hybrid or a combustion car, and why charging from cleaner electricity changes the answer. |

## 9. What makes HaritVahan different

1. **Provenance on every result.** The workbench states how much of each number rests on Indian Primary, Indian Adapted and Global Proxy data. Shares are weighted by contribution at factor-component level, which is stricter than labelling whole rows.
2. **Traceable by construction.** A value cannot enter the model without a source record and a locator. The headline is four clicks from the source page, and continuous integration fails if the data drifts from the register.
3. **India's electricity, done properly.** CEA factors are corrected to delivered electricity (losses, methane, nitrous oxide, fuel chain) for each edition. Imported cells use China's grid, and "Indian pack" never implies "Indian cells".
4. **Honest about gaps.** Missing values are flagged, never counted as zero. Benchmark gaps are explained, not tuned. Validation warnings stay on screen and in every export.
5. **Uncertainty you can reproduce.** Spreads come from the pedigree matrix, and the Monte Carlo uses a fixed seed and an input hash. Data uncertainty is kept apart from the spread between scenarios, never merged.
6. **Results anyone can rerun.** Every export carries a script that rebuilds the total and prints MATCH.
7. **From pack to car.** The engine's own pack results feed a cradle-to-grave comparison of ten popular cars with a recyclability index. Any other car can be added in minutes under the same provenance rules.
8. **Open and portable.** No licensed database, no proprietary service and no AI at run time. It runs offline in one container, or on Vercel or Netlify.
9. **Built like production software.** 251 tests, continuous integration, versioned API contracts, 15 architecture decision records, accessibility and security built in.

## 10. Quality, security and accessibility

| Area | What is in place |
|---|---|
| **Tests** | 251 automated tests: 201 Python (domain, API, contracts, regression against golden results, security, performance), 19 browser journeys in Chrome, and 31 front-end unit tests. All run on every push to GitHub. |
| **Scientific tests required by the brief** | Unit conversions, the functional-unit block, boundary and end-of-life separation, provenance completeness, Monte Carlo reproducibility, grid direction, mass balance, benchmark matching, share reconciliation, missing values not counted as zero, ingestion safety, and exports that match the screen. |
| **Reproducibility** | Fixed seed (20261216), input hashes, immutable runs, and `reproduce.py` in every package. |
| **Security** | A content-security policy with no inline scripts or CDNs, and security headers. A 2 MiB upload limit. A read-only demo mode (`HV_READ_ONLY=1`) and a bearer token for edits (`HV_AUTH_TOKEN`). A non-root container user, and a test that fails if a credential is committed. |
| **Accessibility** | Full keyboard use with a skip link, and labelled controls. A table behind every chart. Status never shown by colour alone (colour, texture, code). Contrast tested in both themes, and animation that pauses and respects reduced-motion settings. |
| **Documentation** | Methodology, implementation guide, architecture, a generated data dictionary and source register, 15 decision records, a verification record and 28 screenshots. |

## 11. Run it

Container (Docker or Podman):

```bash
docker load -i haritvahan-1.2.0-image.tar.gz          # or: podman load -i haritvahan-1.2.0-image.tar.gz
docker run -p 8000:8000 -v haritvahan-data:/data haritvahan:1.2.0
# open http://localhost:8000; API documentation at http://localhost:8000/api/docs
```

From the source code:

```bash
make install   # Python and web dependencies
make run       # builds the workbench and serves http://localhost:8000
make check     # front-end tests, Python tests and browser journeys
```

There are two hosted options. **Vercel** serves the workbench and runs the API as a Python function (`vercel.json`). **Netlify** serves the workbench and forwards `/api/*` to a running API (`netlify.toml`). Set `HV_READ_ONLY=1` for a public demo.

## 12. Limitations, stated before anyone asks

- **Not Indian primary data.** 99.8% of the baseline rests on global proxies. The framework is blended and says so on every screen and export.
- **One input is unresolved.** Pack-assembly electricity (X20) has no traceable open value for e-2W/3W packs. It is excluded and flagged, never counted as zero.
- **The powertrain is a schema demonstration.** Its inventory is synthetic and labelled everywhere.
- **The result is above the literature corridors.** Cell production energy (37.5 kWh per kWh of cells, modelled as electricity) on coal-heavy grids explains it. We did not tune it away.
- **Open data, not ecoinvent.** No licensed database was used, as the brief allows.
- **Some sources are secondary.** The China grid factor is used as published, and one corridor comes from a secondary compilation. Both are flagged for verification.
- **The car figures are screening estimates.** Component masses come from templates, not teardowns. One assembly figure is used for every maker. No battery replacement is assumed.
- **Only one impact category.** Greenhouse gases (GWP100) are the only category.

## 13. Roadmap

1. **Replace the top proxies with Indian data.** Metered cell-plant energy, graphite and cathode data, through ICAT and industry partners. Each is a register entry, not a code change, and the shares update themselves.
2. **Close the gaps.** Metered pack-assembly energy, a sourced motor and controller bill of materials, and an Indian rail freight factor.
3. **Deepen the method.** A Brightway or openLCA adapter with licensed background data, and more impact categories.
4. **Widen the scope.** Cars from screening to full study (teardown masses, maker-specific assembly energy, battery replacement), four-wheeler packs, more chemistries such as sodium-ion, and a review step that promotes added cars into the curated list.

## 14. Team and disclosure

**Team HaritVahan**, Indian Institute of Information Technology Nagpur:

- Atharv Kshatriya (team leader)
- Atharva Sharma
- Pritesh Beladiya
- Jeet Gondaliya
- Chinmay Tupkari

Contact: bt25ece013@iiitn.ac.in

**Disclosure.** The code, tests, documents and finale deck were produced with Claude (Anthropic), an AI assistant, which also helped compile the research. Every result comes from the deterministic engine, and every numeric input carries a source locator so a person can re-verify it.

Further reading: [README](README.md), [implementation guide](implementation.md), [methodology](docs/methodology.md), [terminology](info.md), [demo guide](demo.md).
