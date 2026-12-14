# HaritVahan: terminology and how the solution works

This file has two parts:

- **[Part 1](#part-1-terminology)** explains every term used in the project, grouped by topic, with what each one means in HaritVahan.
- **[Part 2](#part-2-how-we-implemented-the-solution)** explains how the solution is built, step by step, and ends with a worked example of where the headline number, 88.5 kg CO₂e per kWh, comes from.

All numbers here come from the running application and the repository's reference data (`data/reference/`). For the product overview see [product.md](product.md); for the finale demo see [demo.md](demo.md).

---

## Part 1. Terminology

### 1.1 Life-cycle assessment basics

**Life-cycle assessment (LCA)** is a method for adding up the environmental impact of a product across its life: getting the raw materials, processing them, manufacturing, transport, use and disposal. It is standardised by **ISO 14040 and ISO 14044**, which define four phases. HaritVahan follows these phases. It is not a certified or critically reviewed ISO study; that would need an independent panel.

| ISO phase | What it means | Where it is in HaritVahan |
|---|---|---|
| Goal and scope | What is studied, per what unit, and which life stages count | Study setup (product system, functional unit, boundary, method); Methodology page |
| Inventory analysis (LCI) | Listing every input and output with its quantity | Inventory: exchanges with quantities, sources and provenance |
| Impact assessment (LCIA) | Turning the inventory into impacts | GWP100 calculation with IPCC AR6 factors; Results |
| Interpretation | Understanding the result: what drives it, how certain it is, its limits | Contributions, scenarios, uncertainty, sensitivity, validation, limitations |

| Term | Meaning | In HaritVahan |
|---|---|---|
| **Product system** | The set of processes that together make the product being studied | LFP pack, NMC811 pack, or the (synthetic) e-2W powertrain |
| **Functional unit (FU)** | The reference amount every result is expressed per, so that results can be compared fairly | 1 kWh of nominal battery-pack energy; one representative powertrain (plus a per-kg figure); for cars, 1 km driven, averaged over the car's life |
| **System boundary** | Which life stages and processes are counted | The five core stages below; use, maintenance and charging infrastructure are outside |
| **Cradle-to-gate** | From raw-material extraction to the factory gate | The pack-assembly plant gate in the Hosur/Krishnagiri EV cluster, Tamil Nadu (an assumption) |
| **Cradle-to-grave** | The whole life, including use and disposal | Used for the cars comparison |
| **Gate-to-gate** | One process on its own | For example "cell manufacturing (gate-to-gate energy)" |
| **Life-cycle stages** | The steps of the life cycle a result is split into | Core: raw-material extraction, material processing, cell/component manufacture, pack/powertrain assembly, inbound logistics to the gate. Outside the core: use, maintenance, end of life |
| **Life-cycle inventory (LCI)** | The list of all flows into and out of the product system | 26 exchanges in the LFP case study |
| **Exchange** | One line of the inventory: a flow with its quantity per functional unit | Each carries a stage, geography, year, sources, provenance class, pedigree scores, uncertainty and notes |
| **Flow, flow category** | What is exchanged: a material, electricity, transport, waste | Results can be split by flow category |
| **Process** | An activity that turns inputs into outputs | For example "Cell manufacturing" or "Cell materials (aggregated cradle-to-gate datasets)" |
| **Activity data (A)** | The amount of an exchange per functional unit | For example 1.011 kg of graphite per kWh of pack |
| **Emission factor (EF)** | Greenhouse gas per unit of activity | kg CO₂e per kg of material, per kWh of electricity, per tonne-km of freight |
| **Factor component** | One part of a composite factor, with its own gas, source and provenance | Electricity has four: delivered CO₂, methane, nitrous oxide and the upstream fuel chain |
| **Impact category** | The kind of environmental impact measured | Only climate change (GWP100) |
| **Greenhouse gases (GHG)** | Gases that trap heat | Carbon dioxide (CO₂), methane (CH₄, fossil and non-fossil), nitrous oxide (N₂O) |
| **GWP100** | Global warming potential over 100 years: how much a gas warms the climate compared with the same mass of CO₂ | IPCC AR6 values: CO₂ 1, fossil CH₄ 29.8, non-fossil CH₄ 27.0, N₂O 273 |
| **CO₂e (CO₂-equivalent)** | Mass of a gas × its GWP, so different gases add up in one unit | All results are in kg CO₂e |
| **IPCC AR6** | The Intergovernmental Panel on Climate Change's Sixth Assessment Report | GWP values from Working Group I, Chapter 7, Table 7.15 |
| **Characterisation** | Converting each gas into CO₂e with its GWP | Done for every factor component |
| **Characterisation basis** | The GWP set a published CO₂e factor was calculated with (AR4, AR5 or AR6) | Literature factors are not re-characterised; a check reports the mix |
| **Cut-off rule** | Small flows may be left out if evidence shows they matter little | Flows below about 1% of product mass and of GHG; every exclusion is logged with a reason and appears in exports (3 cut-off exclusions in the case study, together 0.9% of mass) |
| **Design exclusion** | Something left out because of how the representative product is designed | The e-2W/3W pack is air-cooled, so liquid coolant is excluded (ADR-0010) |
| **Foreground and background data** | Foreground: the system you model yourself (quantities). Background: generic datasets for upstream supply chains (factors) | Quantities come from cell and pack designs; factors from published datasets |
| **Primary and secondary data** | Primary: measured directly for this system. Secondary: taken from literature or databases | Most inputs are secondary today; see provenance classes below |
| **Contribution analysis / hotspot** | Splitting a total into what each input adds, to find the biggest drivers | Three inputs make up 64% of the baseline |
| **Reconciliation** | Checking that the parts add up to the whole | Contributions must equal the total within 10⁻⁹, or the calculation fails |

### 1.2 Data quality and provenance

| Term | Meaning | In HaritVahan |
|---|---|---|
| **Provenance** | Where a number came from, and how far it fits India | Recorded for every exchange and factor component |
| **Indian Primary (IP)** | A traceable Indian measurement or dataset directly supports the value | Needs an Indian source for both the quantity and the factor. Never assigned by default |
| **Indian Adapted (IA)** | A global or secondary value adjusted with a documented Indian parameter | Needs the adaptation method, Indian parameters and references; the original value is kept |
| **Global Proxy (GP)** | A global value used because no defensible Indian replacement exists yet | Needs a reason and the future Indian data that would replace it |
| **Synthetic (SYN)** | Made-up values that only exercise the software | The powertrain study; labelled on every screen and export |
| **Unresolved** | No traceable value exists | Excluded from the total with a warning, **never counted as zero** (pack-assembly electricity, X20) |
| **Effective class** | The class used when one input mixes classes | The least India-specific of the exchange's class and the factor component's class |
| **Provenance share** | How much of a result rests on each class | Share = positive contributions in that class ÷ all positive contributions. Weighted by contribution at factor-component level, never by counting rows; credits are left out of the denominator |
| **Emission-factor origin (second lens)** | The same contributions grouped by where the emission factor alone comes from, whatever the quantity basis | Shown beside the classes, never instead of them (ADR-0016). Example: 45.4% of the Made-in-India result is computed with Indian Primary factors, although no exchange is Indian Primary, because the quantities still come from global designs |
| **Blended framework** | A model that mixes Indian and global data, and says so | Shown whenever any proxy or adapted input remains; HaritVahan never claims to be a wholly Indian-primary database |
| **Source register** | The list of every document the model uses | `data/reference/sources.json`: 80 records, 407 values |
| **Source record** | One document in the register | Publisher, title, link, type, access method, licence, allowed use, attribution, dates, geography, limitations, status |
| **Locator** | Where in the document a value appears | A page, table or figure, so a person can re-verify it |
| **Values used** | The exact values taken from a source | Each with a key, value, unit and locator |
| **Licence, "cite only"** | What the source's terms allow | Restricted documents are cited by locator and never redistributed; exports carry source metadata only |
| **Source status** | Whether a source can be relied on | Active, Pending approval (added by a user, awaiting review), Unavailable, Superseded |
| **Adaptation note / proxy reason / future data target** | The written justification each class requires | Shown in the evidence drawer and the proxy replacement plan |
| **Proxy replacement plan** | The list of global proxies ordered by contribution, with the Indian data that would replace each | Provenance → Proxy replacement plan; doubles as a data-acquisition plan |
| **Pedigree matrix** | A standard way to score data quality and turn the score into an uncertainty spread | Five indicators scored 1 (best) to 5 (worst): reliability, completeness, temporal, geographical and technological correlation (ecoinvent v3, Weidema et al. 2013) |
| **Basic variance** | The spread a value has even with perfect scores | 0.0006 for materials, energy and factors; 0.12 for transport |
| **Data status** | Whether a value is sourced or an assumption | SOURCED or ASSUMPTION; assumptions are labelled everywhere |
| **Assumptions register** | The team's own assumptions, each with a range and reason | For example sea distance 6,000 km (5,500–7,100), road distance 300 km (250–400), truck payload 10 t (7–16) |
| **Original and canonical value** | The value as the source gives it, and the same value in the model's unit | Both are kept: 387.6 g of graphite per cell becomes 1.011 kg per kWh, with the conversion recorded |

### 1.3 Uncertainty and statistics

| Term | Meaning | In HaritVahan |
|---|---|---|
| **Deterministic result** | The single answer from the central value of every input | 88.5 kg CO₂e per kWh for the baseline |
| **Uncertainty** | How much the answer could vary because the input data are imperfect | Estimated by Monte Carlo from pedigree scores and evidence-based ranges |
| **Scenario spread** | How much the answer changes between deliberate choices (where cells are made, which grid) | Shown on its own chart (73.7–115.9) and never merged with data uncertainty |
| **Probability distribution** | The range of values an input can take and how likely each is | Lognormal (from pedigree scores), triangular (low, most likely, high), uniform, normal |
| **σ ln and GSD** | The spread of a lognormal distribution: σ in log space, and the geometric standard deviation e^σ | Graphite quantity: σ ln 0.055, GSD 1.056, so 95% of draws lie within ×/÷ 1.116 |
| **Not quantified** | An input with no evidence for a range | Held fixed and listed, never given an invented spread |
| **Monte Carlo simulation** | Rerunning the calculation thousands of times with inputs drawn from their distributions | 10,000 runs by default |
| **Seed** | The starting number of the random generator; the same seed gives the same draws | 20261216, with NumPy's PCG64 generator, so the result reproduces exactly |
| **Shared sampling** | One random draw per factor per run, used by every exchange that uses that factor | Keeps correlated inputs consistent |
| **Median, mean** | The middle value of the runs; the average | Median 90.6, mean 90.8 |
| **Percentiles (P5, P95)** | The value below which 5% (or 95%) of runs fall | P5 84.2, P95 97.9: 90% of runs fall in between |
| **Standard deviation, coefficient of variation (CV)** | The typical distance from the mean; the standard deviation divided by the mean | Standard deviation 4.2, CV 4.5% |
| **Histogram** | A bar chart of how often each range of results occurred | 40 bins on the Overview and Results |
| **Sensitivity analysis** | Finding which inputs drive the uncertainty | Spearman rank correlation for every sampled input |
| **Spearman rank correlation (ρ)** | How strongly an input and the total rise and fall together, from −1 to +1, using ranks | Cell production energy: ρ 0.73 |
| **ρ² share** | An input's ρ² divided by the sum over all inputs: an approximate share of the variance | Cell production energy explains about 56% |
| **Tornado chart** | Bars of the strongest drivers, largest on top | Results → Sensitivity |
| **Stale result** | A Monte Carlo run whose inputs no longer match the current result | Labelled stale and not exported |

### 1.4 Electricity and the India adaptation

| Term | Meaning | In HaritVahan |
|---|---|---|
| **Grid emission factor** | CO₂ (or CO₂e) per unit of electricity | Written as t CO₂/MWh, which equals kg CO₂/kWh; a test makes sure it is never multiplied or divided by 1,000 by mistake |
| **CEA CO₂ Baseline Database** | The Central Electricity Authority's official CO₂ factors for India's grid, one edition a year | v22.0 for FY 2025-26: 0.675 (base); v21.0 for FY 2024-25: 0.710; v20.0 for FY 2023-24: 0.727 |
| **FY** | Indian financial year, April to March | FY 2025-26 = April 2025 to March 2026 |
| **Generation side** | Emissions per unit of electricity generated at the power station | What CEA publishes: CO₂ only |
| **Delivered electricity** | Electricity as received by the factory, after grid losses | What a plant actually uses, so the factor is corrected |
| **T&D losses** | Electricity lost in transmission and distribution | 17.7% all-India (FY 2022-23, CEA via RBI); 3.55% transmission only, for a plant connected at high voltage |
| **Delivered-electricity correction** | Converting the generation factor to a delivered one | EF delivered = EF generation ÷ (1 − losses) |
| **CH₄ and N₂O from combustion** | Small amounts of methane and nitrous oxide from burning coal | IPCC 2006 Tier 1 ratios for coal power (1 kg CH₄ and 1.5 kg N₂O per TJ, against 96,100 kg CO₂ per TJ), with AR6 GWPs |
| **Upstream fuel chain** | Emissions from mining and transporting fuel before it is burnt | +7.89% of the direct CO₂ (IPCC AR5 Working Group III medians for pulverised coal) |
| **Double counting** | Counting the same emission twice | Avoided: the upstream uplift excludes stack methane and nitrous oxide, which are counted separately |
| **Composite factor** | All the components together | India, CEA v22.0, all-India losses: 0.889 kg CO₂e per delivered kWh |
| **China grid factor** | The factor for cells made in China | 0.5366 kg CO₂/kWh (MEE/NBS 2022), used as published for consumption-side accounting (flagged for verification); 0.581 with the same methane, nitrous oxide and fuel-chain additions |
| **Blocked edition** | A value from the Round 1 abstract that could not be verified | The "conservative, excluding renewables" factor is listed but blocked until checked against the CEA workbook |
| **Low-carbon site** | A plant with its own clean supply, such as a solar or wind power purchase agreement | A user assumption only, with a written justification; the illustrative template uses 0.20 kg CO₂e/kWh |

### 1.5 Battery and powertrain terms

| Term | Meaning | In HaritVahan |
|---|---|---|
| **Li-ion cell, pack** | A cell is one electrochemical unit; a pack is many cells with electronics, housing and wiring | The case study models cell materials, cell manufacture, the battery management system and the pack enclosure |
| **Nominal pack energy (kWh)** | The rated energy a pack stores | The functional unit: 1 kWh |
| **e-2W, e-3W** | Electric two-wheelers (scooters, motorcycles) and three-wheelers (autos, cargo) | The case-study pack is for these vehicles |
| **LFP** | Lithium iron phosphate, a cathode chemistry: cobalt-free, robust, lower energy density | The case-study chemistry |
| **NMC811** | Lithium nickel manganese cobalt oxide, 8 parts nickel to 1 manganese to 1 cobalt: higher energy density | The chemistry variant: 96.3 kg CO₂e per kWh |
| **Cathode active material (CAM)** | The material at the positive electrode that stores lithium | LFP cathode: 14.4 kg CO₂e per kWh of pack |
| **Anode, graphite** | The negative electrode material | 75% synthetic and 25% natural graphite in the case study: 20.5 kg CO₂e per kWh |
| **Synthetic and natural graphite** | Synthetic graphite is made by heating carbon to very high temperatures (energy-intensive); natural graphite is mined and purified | Natural graphite only: 73.7 kg CO₂e per kWh (−16.6%) |
| **Binders: PVDF, CMC, SBR** | Polymers that hold electrode particles together | PVDF on the cathode; CMC and SBR on the anode |
| **Conductive carbon black** | Carbon added to help electrons move | Below the cut-off; excluded with a logged reason |
| **Current collectors** | Thin metal foils carrying current out of the electrodes | Aluminium foil (cathode), copper foil (anode) |
| **Electrolyte** | The liquid that carries lithium ions between electrodes | LiPF₆ salt in carbonate solvents |
| **Separator** | A porous plastic film keeping the electrodes apart | Polyolefin |
| **Cell housing** | The case around a cell | A prismatic aluminium can |
| **BMS** | Battery management system: electronics that monitor and protect the cells | Included as an exchange |
| **Pack enclosure** | The box holding the cells | Low-alloyed steel, plus stainless-steel parts |
| **Cell production energy** | The energy a cell factory uses: coating, drying, dry rooms, formation and ageing | 37.5 kWh per kWh of cells (Degen et al. 2023, range 30–55), modelled as electricity (ADR-0009). The largest single driver of the result and of its uncertainty |
| **Gigafactory** | A large-scale cell factory | Production-energy figures come from gigafactory models |
| **BatPaC, GREET** | Argonne National Laboratory's battery design model and life-cycle model | Used for pack ratios and the NMC811 composition |
| **Imported and domestic cells** | Cells made abroad (China here) or in India | Two different scenarios; "pack assembled in India" never implies "cells made in India" |
| **Mass balance** | Checking that the inventory's mass matches the declared product mass | Cell and pack masses within ±2% |
| **Cell-level subtotal** | The part of the result that belongs to the cell alone | 82.8 kg CO₂e per kWh; compared only with cell benchmarks, never with a pack total |
| **Electric powertrain** | Motor, controller (inverter), on-board charger and DC-DC converter | Modelled with synthetic placeholders; 11.5 kg, reported per powertrain and per kg |

### 1.6 Scenarios, freight and end of life

| Term | Meaning | In HaritVahan |
|---|---|---|
| **Scenario** | A named, saved set of choices and parameter changes | 12 templates; each records an owner, a confidence level and sources |
| **Baseline scenario** | The reference case every scenario is compared with | Cells imported from China, CEA v22.0, all-India losses |
| **Parameter, override** | A named input (such as a distance) and a scenario's changed value for it | Overrides are checked against stated bounds and whether the parameter may be changed |
| **Cell origin** | Where cells are manufactured | Imported (China grid plus a sea leg) or domestic (Indian grid) |
| **Cell-material sourcing, Made-in-India pathway** | Whether the cathode material and the aluminium foil and can are imported or made in India | `INDIA_LOCALISED` needs domestic cells. It swaps in Indian cathode material (13.8 kg CO₂e/kg, Verma et al. 2026) and Indian primary aluminium (18.1, CCTS baselines). Graphite, copper foil, electrolyte and separator stay imported. Total 115.9, 68% on Indian data |
| **CCTS, GEI** | India's Carbon Credit Trading Scheme, and the greenhouse-gas emission intensity (t CO₂e per tonne of product) it notifies for each obligated plant | The 2023-24 baselines of all 8 aluminium smelters and 5 refineries give the Indian aluminium factor |
| **PLI-ACC** | The Production Linked Incentive scheme for Advanced Chemistry Cell batteries, which rewards cell making and local value addition in India | The policy reason for the Made-in-India pathway |
| **Tonne-km** | One tonne moved one kilometre: the unit of freight | Road freight factor per tonne-km (India GHG Platform 2015), divided by the assumed payload |
| **TEU, TEU-km** | Twenty-foot equivalent unit: one standard container. TEU-km is one container moved one km | Sea freight uses GLEC Framework v3.1 factors per TEU-km divided by the assumed cargo per TEU (10 t); TEU-km is never converted to tonne-km by a unit rule |
| **GLEC Framework** | The Global Logistics Emissions Council's freight emissions method | Source of the container-ship factors |
| **Rail gap** | No traceable Indian rail freight factor exists | Choosing rail marks the road legs unresolved, with a warning, instead of inventing a value |
| **Recycled content** | The share of a metal that comes from scrap instead of ore | Aluminium and steel at 20%: 85.8 kg CO₂e per kWh (−3.0%) |
| **End of life (EOL)** | What happens after use: collection, recycling, disposal | A separate extension, never added to the core total |
| **BWMR 2022** | India's Battery Waste Management Rules 2022, which put producers responsible for collecting and recycling batteries (extended producer responsibility) and set minimum material-recovery targets | Recovery targets of 70%, 80% and 90% by dry weight are scenario options |
| **Avoided burden, credit** | Recycled material replaces new material, so the emissions of making the new material are counted as avoided | Credits for aluminium and steel only, with a net-scrap correction (EN 15804 Module D style); copper, active materials and stainless steel are listed as not credited |
| **Net scrap** | Scrap recovered at end of life minus scrap already used as input | Prevents crediting the same recycled material twice |
| **Recycling process emissions** | Emissions of the recycling itself | 7.5% of the cradle-to-gate result (range 5–10%, Gutsch and Leker 2024) |

### 1.7 Validation terms

| Term | Meaning | In HaritVahan |
|---|---|---|
| **Validation check** | An automatic test of the model's inputs or results | 17 checks on every version and scenario, each with a status (pass, warning, fail, information), details and the inputs affected |
| **Benchmark** | A published result used for comparison | 10 benchmark records, such as the EES 2025 LFP cell |
| **Benchmark matching** | Comparing only like with like | Functional unit, chemistry, boundary, geography and method must match first |
| **Benchmark reproduction** | Running our model with the benchmark's own settings | EES 2025 LFP cell, German grid, same graphite blend: ours 78.7 against 71.2 (+10.5%). Anode, cathode and remaining materials agree within 1.2%; cell production energy explains the gap |
| **"Explained, not tuned"** | A gap is reported with its cause instead of adjusting inputs until it disappears | The rule for every benchmark and corridor |
| **Plausibility corridor** | A range from the literature that a result should normally fall within | LFP cell 54–69 (Peiseler 2024) and 31–71 (a compilation); our cell-level 82.8 sits above both, explained by cell production energy on coal-heavy grids |
| **Regression test, golden fixture** | Comparing today's results with saved known-good results | Golden totals for 3 product systems × 11 scenarios, plus Monte Carlo statistics |
| **Comparability rules** | When two results may be compared | Blocked if the functional unit, boundary, method or scope differ (so pack against powertrain is blocked); a warning if chemistries differ, data are synthetic, or end of life is on one side only |

The 17 checks are listed in [Part 2, step 7](#step-7-validate).

### 1.8 Cars comparison terms

| Term | Meaning | In HaritVahan |
|---|---|---|
| **BEV, HEV, ICE, CNG** | Battery-electric vehicle; (strong) hybrid electric vehicle; internal-combustion engine (petrol or diesel); compressed natural gas | Five BEVs, two strong hybrids, one each of petrol, diesel and CNG |
| **Strong hybrid** | A car whose engine and electric motor both drive the wheels; it can run briefly on electricity alone and is charged only by the engine and braking | Toyota Urban Cruiser Hyryder and Innova Hycross |
| **g CO₂e/km** | Lifetime emissions divided by lifetime distance | The cars' functional unit |
| **Lakh** | 1,00,000 in the Indian numbering system | 1.5 lakh km = 1,50,000 km at 12,000 km a year (12.5 years) |
| **Phases** | Parts of a car's footprint | Battery production, rest of production, driving, maintenance; end of life is shown separately |
| **Kerb weight** | The car's mass ready to drive, without passengers or luggage | Sources the component masses |
| **Component template** | Generic masses and materials of a car part, scaled to each car | Powertrain parts sized from the specification; the body takes the rest |
| **Glider** | The body, chassis and interior: the car without its powertrain | Takes the remaining kerb mass, which must be 50–90% |
| **Assembly energy** | Energy of the car factory | Maruti Suzuki's reported Scope 1+2 per vehicle (337 kg CO₂e), applied to every car |
| **Scope 1+2** | A company's direct emissions plus those from its purchased electricity | Used only for car assembly |
| **Claimed and real-world consumption** | Range or mileage from the official test against what drivers actually get | Real-world figures are used for driving emissions |
| **MIDC, ARAI** | The Modified Indian Driving Cycle and the Automotive Research Association of India, which runs the official tests | The cycle behind claimed figures |
| **Claimed-to-real ratio** | Claimed efficiency divided by real-world efficiency | 1.39 for electric cars (range 1.13–1.59) and 1.27 for hybrid and combustion cars (1.15–1.35), from cars with measured figures; used only when a car has none |
| **At the plug, charging efficiency** | Electricity drawn from the socket, including charging losses | 88% charging efficiency, plus grid losses |
| **Well-to-wheel (WTW)** | Fuel supply (well-to-tank) plus burning it (tank-to-wheel) | Fuel supply of 19.3 g CO₂e/MJ for petrol and diesel, 15 for CNG |
| **E20** | Petrol with 20% ethanol | Ethanol at 40 g CO₂e/MJ over its life cycle: 2.56 kg CO₂e per litre of E20 |
| **Electricity settings** | Three grids for charging electric cars | Today's grid 0.889 kg CO₂e/kWh; decarbonising grid 0.721 (3.4% lower each year, averaged over 12.5 years); rooftop solar 0.041 (IPCC AR5 median) |
| **Payback (break-even) distance** | How far an electric car must drive before its larger production footprint is paid back by lower driving emissions | Windsor against Scorpio-N: about 8,000 km; "no payback" if the lines do not cross within 6,00,000 km |
| **Probability lower** | The share of Monte Carlo runs in which the electric car is lower than the other car | Windsor against Scorpio-N: 100%; against Hycross: 73% |
| **Recyclability index** | 10 × mass recovered as material at end of life ÷ kerb mass | 7.7–7.9 out of 10; energy recovery does not count |
| **Recovery rates** | Share of each material recovered as material in India today | Steel 95%, aluminium 90%, copper 85%, plastics 15%, glass 20%, traction battery 90% (the BWMR minimum) |
| **Screening estimate** | A first-pass estimate from public data, not a verified result | The status of every car figure; stated on every view |
| **Recipe** | A rule that points into the source register instead of a bare number | Every value in `vehicles.json` is a recipe: a source key, a scaled value, a mean of several, and so on |
| **Car checks** | The model's tests of itself | CAR-COMPOSITION (material split against ICCT's average Indian hatchback), CAR-GLIDER (body 50–90%), CAR-RECONCILE (phases add up) |
| **Car card** | A small JSON file describing a car to add: the car, its sources and its figures | Filled in by the "Add a car" dialog, or by hand |
| **Added car** | A car brought in through "Add a car" | Marked "Added"; its sources start as Pending approval; the ten curated cars are unaffected |

### 1.9 Software and engineering terms

| Term | Meaning | In HaritVahan |
|---|---|---|
| **Workbench** | An application for doing analysis, not just viewing it | Nine sections in four groups: Study, Data, Analysis, Report |
| **Evidence drawer, drill-down** | A side panel that opens when you click a number, showing what is behind it | From the headline to the source page in four clicks |
| **API** | Application programming interface: how programs talk to the system | A JSON API at `/api/v1` with 59 operations |
| **OpenAPI** | A standard description of an API | The document is at `/api/v1/openapi.json`; readable docs at `/api/docs` |
| **JSON Schema, contract** | A formal description of a data format | 25 schemas; tests check live API responses against them |
| **Modular monolith** | One application split into strict internal modules | The science package has no web or storage code (ADR-0001) |
| **Adapter** | An interface that lets one part be swapped for another | The calculation engine sits behind an adapter with a slot for Brightway or openLCA (ADR-0004) |
| **Starlette, uvicorn, Pydantic** | A Python web framework, its server, and a data-validation library | The API layer and the strict domain models |
| **SQLite, WAL, trigger** | A file-based database; write-ahead logging; rules the database runs automatically | Triggers refuse any change or deletion of versions, runs and raw uploads |
| **Immutable version, copy-on-write** | A saved state that is never changed; an edit makes a new copy | Every study change creates a new version; a stale edit returns 409 Conflict |
| **Content hash, input hash** | A SHA-256 fingerprint of a version's content, or of everything a calculation used | The same inputs return the same saved run |
| **Run, job** | A saved calculation snapshot; a background task (Monte Carlo) | Runs are immutable; jobs report progress |
| **Audit log** | An append-only record of who did what and when | Creates, versions, imports, exports, notes, added and removed cars |
| **Ingestion** | Importing data from a file | The raw file is stored unchanged; only a fully valid import creates a version; failed and partial imports never replace good data |
| **Read-only mode, bearer token** | Ways to protect editing | `HV_READ_ONLY=1` disables edits for public demos; `HV_AUTH_TOKEN` requires a token for edits |
| **CSP** | Content-security policy: browser rules that block unexpected scripts | No inline scripts and no external CDNs |
| **React, TypeScript, esbuild** | A UI library, typed JavaScript, and a fast bundler | The workbench |
| **Hash URL state** | Keeping the page, study, scenario, filters and tabs in the address | Every view can be linked and bookmarked |
| **Design tokens, themes** | Named colours, sizes and spacing used everywhere | Paper and Night themes; provenance shown as colour + texture + code |
| **Container (OCI image), Docker, Podman** | A packaged application that runs the same everywhere | Image `haritvahan:1.3.0`; data in the `/data` volume |
| **CI** | Continuous integration: tests run automatically on every push | GitHub Actions: Python tests and data-drift check, web checks, browser journeys, container build and smoke test |
| **Unit, integration, contract, regression, end-to-end tests** | Tests of a single function, of the API, of data formats, against known-good results, and of whole user journeys in a browser | 201 Python, 31 front-end and 19 browser tests |
| **ADR** | Architecture decision record: a short note of a hard-to-reverse choice and why | 15 records in `docs/decisions/` |
| **Template narrative** | A written summary filled from templates with citations | No language model runs inside the application (ADR-0011) |
| **reproduce.py** | A dependency-free script inside every ZIP export | Rebuilds the total from the exported inputs and prints MATCH |

---

## Part 2. How we implemented the solution

### The design in one picture

```text
 Source documents          Evidence register          Reference data            Studies
 CEA, IPCC, papers,  ──►   sources.json        ──►    factors, electricity, ──► product system,
 specs, road tests          80 records,                case studies,             inventory, scenarios
                            407 values + locators      benchmarks, cars          (immutable versions)
                                                                                     │
                                                                                     ▼
 Workbench  ◄──  API  ◄──  Exports  ◄──  Validation  ◄──  Monte Carlo  ◄──  Engine  ◄──  Scenario resolver
 9 sections      59 ops    6 formats     17 checks        10,000 runs      Σ A × EF      cell origin, grid,
 drill-down                reproduce.py  benchmark        fixed seed       contributions freight, recycled
                                                                                         content, EOL
```

Four principles shaped every step:

1. **Traceable by construction.** A number cannot enter the model without a source record and a locator.
2. **Honest gaps.** Missing data are flagged, never zero; benchmark gaps are explained, never tuned.
3. **Two kinds of uncertainty kept apart.** Uncertainty in the data and the spread between scenarios are shown separately.
4. **Reproducible.** The same inputs always give the same saved result, and every export can be rebuilt.

### Step 1: collect the evidence

- Every document the model uses is a record in `data/reference/sources.json`, with the exact values taken from it (`values_used`), each with a unit and a locator.
- `scripts/build_reference_data.py` builds all reference data from the register. It can read a number only through `sv(source_id, key)`, so an unsourced number has nowhere to come from. Its outputs are factors, electricity editions, case studies, scenario templates, benchmarks, end-of-life data and the cars data.
- Continuous integration rebuilds the reference data on every push and fails if the result differs from what is committed.

### Step 2: describe the product

- A **product system** holds its functional unit, boundary, declared masses and parameters.
- Each **exchange** has a quantity in one of four modes:
  - **LITERAL:** the source value, its unit, the conversion and the result. For example, 387.6 g of graphite per cell ÷ 383.4 Wh per cell = 1.011 kg per kWh.
  - **PARAM:** linked to a parameter, such as cell production energy of 37.5 kWh per kWh.
  - **TRANSPORT:** mass × distance ÷ load.
  - **UNRESOLVED:** recorded with its reason.
- A **unit registry** checks dimensions. Incompatible units raise an error instead of converting silently, and container-kilometres (TEU-km) are never turned into tonne-kilometres.
- **Data can be imported** from CSV or JSON. The importer reports missing columns, unknown units, sources or factors, negative quantities, duplicates and provenance-rule breaches. `POST /api/v1/ingest/validate` checks a file without storing anything.

### Step 3: adapt it for India

The **scenario resolver** (`lca_core/scenarios/resolver.py`) applies a scenario's settings:

- **Cell origin:** it switches between imported cells (China-grid electricity, then finished cells shipped to Chennai and trucked to the pack plant) and domestic cells (Indian-grid electricity, with cell materials shipped to Chennai and trucked to an Indian cell plant).
- **Cell materials:** with domestic cells, the Made-in-India pathway swaps the imported cathode material, aluminium foil and can for India-made ones with the same quantities and Indian factors. It splits the freight into a sea leg for what is still imported and a road leg from Indian suppliers (ADR-0016).
- **Overrides and gaps:** parameter overrides are checked against their bounds. Rail marks road legs unresolved, because no Indian rail factor is sourced.
- **Grid:** it picks the CEA edition and the loss option.

The **electricity model** (`lca_core/scenarios/electricity.py`) builds each grid factor from four components:

| Component | Formula or source | India, CEA v22.0, all-India losses | Provenance |
|---|---|---:|---|
| Delivered CO₂ | 0.675 ÷ (1 − 0.177) | 0.8202 | Indian Primary |
| Methane | IPCC 2006 ratio × GWP 29.8 | 0.0003 | Indian Adapted |
| Nitrous oxide | IPCC 2006 ratio × GWP 273 | 0.0035 | Indian Adapted |
| Upstream fuel chain | 7.89% of direct CO₂ | 0.0647 | Global Proxy |
| **Total** | | **0.889 kg CO₂e/kWh** | |

### Step 4: calculate

The engine (`lca_core/calculation/engine.py`) computes

> GHG = Σ over exchanges i of A<sub>i</sub> × EF<sub>i</sub>

with each factor split into components (gas amount × GWP). It then:

- **sums contributions** by exchange, stage, material, component group, flow category, gas, data status, characterisation basis and provenance class;
- **checks reconciliation:** contributions must equal the total within 10⁻⁹, or the calculation fails;
- **leaves out unresolved exchanges** with a warning, and never counts them as zero;
- **records its context:** the engine version, method version, factor-library and electricity-model versions, and an **input hash** (SHA-256 of everything used).

The API saves each calculation as an **immutable run**. Identical inputs return the same run; changed inputs create a new one and never overwrite the old.

### Step 5: classify provenance

- **Rules for each exchange:** `lca_core/provenance/rules.py` rejects a missing class or source, an adapted value without an adaptation note, a proxy without a reason, synthetic data labelled as primary, and "Indian Primary" data that is not Indian.
- **Shares (ADR-0007):** every positive contribution is attributed to the effective class of each factor component, the least India-specific of the exchange's and the component's classes. An "adapted" Indian electricity exchange therefore still shows its global-proxy upstream part honestly.
- **Second lens (ADR-0016):** the same contributions are also grouped by the class of the emission factor alone. This shows how much of the result is computed with Indian emission data even where the quantity is global. It sits beside the shares and never replaces them.

### Step 6: quantify uncertainty

1. **Pedigree scores become a spread.** Each input's five pedigree scores add variance in log space: σ²<sub>ln</sub> = basic variance + the sum of the indicator variances. For the graphite quantity (scores 2, 3, 1, 4, 2) that is 0.0006 + 0.0024 = 0.003, so σ ln = 0.055 and GSD = 1.056.
2. **Evidence gives ranges.** Where a source gives bounds, a triangular or uniform range is used with a written justification. Cell production energy, for example, is triangular 30–37.5–55 kWh per kWh.
3. **Monte Carlo** (`lca_core/uncertainty/montecarlo.py`): 10,000 vectorised runs with seed 20261216. Each factor component is drawn once per run and shared by every exchange that uses it.
4. **Sensitivity:** Spearman ρ between each sampled input and the total. In the baseline, cell production energy has ρ 0.73 and about 56% of the variance.
5. **Scenario spread:** `POST /studies/{id}/spread` gives the deterministic total of every scenario, shown on its own chart, never merged with the Monte Carlo interval.

### Step 7: validate

`lca_core/validation/checks.py` runs 17 checks on every version and scenario. In the baseline, 12 pass, 5 give warnings and none fail.

| Check | What it tests | Baseline |
|---|---|---|
| UNITS | Units are known, and factor denominators match quantities | Pass |
| MASS_BALANCE | Inventory mass matches the declared cell and pack masses (±2%) | Pass |
| QUANTITIES | No negative quantities, no duplicates | Pass |
| PROVENANCE | Every exchange has a class and a source, or an explicit unresolved status | Pass |
| UNRESOLVED | Unresolved exchanges are excluded and listed, not zero | Warning: X20 |
| CUT_OFF | Exclusions are logged and stay below the cut-off | Warning: 3 cut-off exclusions (0.9% of mass) and 1 design exclusion for a reviewer to confirm |
| GRID_DIRECTION | A lower grid factor never raises electricity emissions, and a higher one never lowers them | Pass |
| MONOTONICITY | Distance, recycled content and graphite route move the result the right way | Pass |
| ELECTRICITY_ACCOUNTING | Losses, methane, nitrous oxide and upstream are applied; edition, year and units recorded | Pass |
| CHARACTERISATION_BASIS | Which GWP sets published factors used | Warning: 6 families, not re-characterised |
| SYNTHETIC | How much of the result rests on synthetic or assumed values | Pass: 0.5% on labelled assumptions |
| SOURCES | Sources are active, recent and licensed | Pass: 18 sources |
| PLAUSIBILITY | The result against literature corridors | Warning: above two corridors, explained |
| RECONCILIATION | Contributions add up to the total | Pass |
| EOL_SEPARATION | Turning on end of life leaves the core total unchanged | Pass |
| BENCHMARK | The EES 2025 cell reproduced | Warning: +10.5%, gap explained |
| REGRESSION | Seeded studies match their golden results | Pass |

`lca_core/validation/benchmarks.py` matches benchmarks by scope before any comparison and reproduces the EES 2025 cell component by component.

### Step 8: show it and export it

- **Supply-chain network** (`lca_core/reporting/network.py`, ADR-0013):
  - **Shape:** the inventory is turned into a tree rooted at the factory gate. Each exchange is a node with its own contribution; hubs collect the cell plant, pack plant and assembly; freight legs sit between hubs in shipping order.
  - **Link widths:** a link's width is the CO₂e it carries, so the gate equals the total.
  - **Gaps:** excluded and unresolved exchanges are ghost nodes with no value.
  - **Domestic cells:** the cell plant moves to Tamil Nadu, and the sea leg for finished cells disappears.
- **Drill-down:** the URL holds which drawer is open. Drawers show the formula and stage table for the total, and for each exchange the original quantity, factor components, contribution, provenance, pedigree and sources. The source drawer shows every value used, with its locator and where it is used.
- **Exports** (`lca_core/reporting/export.py`) are built from the saved snapshot:
  - the formats: JSON package, CSV bundle, Excel workbook (openpyxl), HTML report (Jinja2), PDF report (ReportLab);
  - the ZIP package, which holds all of these plus `reproduce.py`. Running `python reproduce.py package.json` rebuilds the total from primitive values and prints MATCH.

### Step 9: store it and serve it

- **SQLite tables:** studies, versions, runs, jobs, raw files, ingestions, notes, audit log, user sources, user templates and added cars. Triggers make versions, runs, raw files and the audit log unchangeable.
- **The API** (`services/api/`, Starlette) has 59 operations. Every response that matters has a JSON Schema contract. Errors come back as structured messages: 400 bad request, 404 not found, 409 conflict.
- **Security:** a content-security policy, security headers, a 2 MiB upload limit, a read-only mode and an optional bearer token for edits.
- **The workbench** (`apps/web/`, React and TypeScript) talks only to the typed API client and keeps all view state in the URL. Its charts are hand-built SVG.

### Step 10: the cars comparison

`lca_core/vehicles/` reuses the engine's results:

- **Data as recipes:** every value in `vehicles.json` is a recipe pointing into the register: a source key, a scaled value, a mean of several sources, a battery-size adjustment, or a peer-ratio estimate. Bare numbers are rejected.
- **Battery:** pack size × the core engine's own pack result (LFP 88.5, NMC811 96.3 kg CO₂e per kWh) with their Monte Carlo ranges. Hybrid packs are counted by mass.
- **Rest of production:**
  - powertrain parts are sized from each car's specification; the body takes the rest of the kerb weight;
  - each part's materials × material factors (for example Indian steel 2.54 and aluminium 7.75 kg CO₂e/kg at a 50% recycled share);
  - plus 337 kg CO₂e of assembly per car.
- **Driving:**
  - electric cars: real-world kWh per km ÷ 0.88 charging efficiency × the grid factor at the plug;
  - petrol, diesel and CNG: well-to-wheel, with petrol as E20.
- **Maintenance:** tyres every 50,000 km after the first set, a 12 V battery every 4 years, oil every 10,000 km, coolant and brake fluid.
- **Uncertainty:** 10,000 draws shared across cars, so every pair of an electric car and another car gets a probability that the electric car is lower, and a break-even distance from the cumulative curves.
- **End of life:** the recyclability index by material and by component, and a separate steel and aluminium credit, never subtracted.
- **Network:** each car becomes a component network drawn by the same renderer as the supply chain, with "Lifetime total" as the root.

### Step 11: adding a car

`lca_core/vehicles/drafts.py` turns a **car card** into the same kind of recipe entry a curated car has:

- **Provenance from the kind of document:** the maker's Indian page or an Indian road test is Indian Primary, an Indian listing Indian Adapted, an overseas source Global Proxy.
- **Units converted with a recorded scale:** PS to kW ×0.7355, hp to kW ×0.7457, cc to litres ×0.001.
- **Generic parts from the assumptions register:** tyres by rim size, fluids, gearbox or driveline, a hybrid's power electronics and battery mass.
- **Real-world use:** with no real-world figure, the claimed figure ÷ the curated cars' claimed-to-real ratio, flagged as an assumption.
- **Checks before saving:** plausible ranges, a unique name, and a body share of 50–90%. Problems come back in plain words, tagged with the step and field.

`POST /api/v1/vehicles/check` previews the car without storing anything. `POST /api/v1/vehicles` stores it in the database with its new sources as Pending approval.

The model takes added cars as a separate layer, and each one draws its random inputs from its own stream, seeded by the run seed and the car's id. **Adding or removing a car never changes a curated car's result**, and tests check this.

### Worked example: where 88.5 comes from

**By stage** (baseline, kg CO₂e per kWh of pack):

| Stage | kg CO₂e | Share |
|---|---:|---:|
| Raw-material extraction | inside the material datasets | — |
| Material processing | 64.6 | 73.1% |
| Cell and component manufacture | 23.3 | 26.4% |
| Pack assembly | 0 (X20 unresolved, excluded and flagged) | — |
| Inbound logistics to the factory gate | 0.5 | 0.5% |
| **Total** | **88.5** | |

**The largest exchanges:**

| Exchange | How it is calculated | kg CO₂e |
|---|---|---:|
| X13 Cell-manufacturing electricity, China grid | 37.5 kWh per kWh × 0.581 kg CO₂e/kWh (China factor 0.5366 + methane, nitrous oxide and upstream) | 21.8 |
| X01 Graphite anode (75% synthetic, 25% natural) | 1.011 kg per kWh × about 20.2 kg CO₂e/kg | 20.5 |
| X06 LFP cathode active material | quantity × the LFP cathode factor (7.6 kg CO₂e/kg) | 14.4 |
| X12 Cell housing (aluminium can) | quantity × the aluminium factor | 11.9 |
| X10 Electrolyte | quantity × the electrolyte factor | 5.1 |

These five make up 73.6 of the 88.5. All of them are made in China in this scenario and are global proxies, which is why 95.7% of the baseline is Global Proxy. The Indian Adapted 4.3% is the India-located part: pack steel (2.6, Ministry of Steel average 2.54 kg CO₂/kg), stainless parts (1.0, Jindal Stainless's inventory) and the Indian road-freight legs.

**What changes when cells are made in India.** X13 is replaced by X14: 37.5 kWh per kWh × 0.889 kg CO₂e/kWh = 33.3. Finished cells are no longer shipped; cell materials are shipped to Chennai and trucked to the Indian cell plant instead. The total becomes 100.0 (+13.1%), and the Indian Adapted share rises to 34.7%, because the delivered Indian electricity is now in the inventory.

**What changes when the cathode material and aluminium are made in India too.** X06 becomes X27: 1.894 kg per kWh × 13.81 kg CO₂e/kg = 26.1 (Indian grid; global dataset 14.4). X12 becomes X29: 0.861 kg per kWh × 18.12 = 15.6 (CCTS smelter and refinery baselines; global 11.9). The foil, X28, is 2.1. The total becomes 115.9 (+31.1%). The Indian Adapted share is 68.0%, and 45.4% of the result is computed with Indian Primary emission factors. The lesson is that localising on today's coal-heavy supply raises the footprint, so clean power has to come with it.

**How sure we are.** Across 10,000 runs the median is 90.6, and 90% of runs fall between 84.2 and 97.9. The median sits slightly above 88.5 because the lognormal and triangular spreads are skewed upward (cell production energy can rise to 55 kWh per kWh but fall only to 30). Cell production energy drives most of the spread, so metered data from a cell plant would narrow it the most.

**How to check it yourself.** On the Overview, select "Show how this total is built" to see the stage table. Select a stage, then an exchange, then its source: four clicks from 88.5 to the document and its locator. Or export the ZIP package and run `python reproduce.py package.json`, which rebuilds 88.454941969 from the exported inputs and prints MATCH.
