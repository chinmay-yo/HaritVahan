# HaritVahan: demo guide and jury questions

Everything the team needs for the grand finale (16–18 December 2026): how to set up, what to show and say, the numbers to know, the questions a jury is most likely to ask with answers, and what to do if something goes wrong.

The message to leave the jury with is the last slide of the deck: **"Challenge any number."** Trace it to its source, see how it was adapted for India, rerun it, and see how uncertainty changes the conclusion. Every part of the demo should prove that sentence.

Related files: [product.md](product.md) (what the product is), [info.md](info.md) (every term explained), `docs/presentation/HaritVahan_Grand_Finale.pptx` (20-slide deck with speaker notes).

---

## 1. Before the demo

### 1.1 The day before

- [ ] **Load the container image on the demo laptop** and run it once with a fresh data volume (commands in 1.2). The app needs no internet: fonts, charts and data are all inside the image.
- [ ] **Rehearse with a stopwatch.** The 5-minute script in section 3 should finish in 4:45.
- [ ] **Prepare a real car card for "Add a car".** In the app, open Cars → Add a car → "Download a blank card". Fill it in from the maker's Indian specification page and a road test. Keep the figures and page references exact, and check that the card gives a sensible result. Save it on the desktop as `car-card-<model>.json`. Rehearse with the example card in the appendix, but show a real car to the jury.
- [ ] **Open the deck** in presenter view. The speaker notes on each slide match this guide.
- [ ] **Have a backup ready:** the 30 screenshots in `docs/screenshots/` (section 9 lists which one to show for each step), the PDF report from the export, and the deck.
- [ ] **Agree roles:**
  - a **driver** who operates the laptop;
  - a **narrator** who speaks;
  - **one owner per question topic**: method and data, India adaptation and results, cars, technology and AI.
- [ ] **Note each member's own contribution** in one sentence. The jury may ask who did what.

### 1.2 Start the app

```bash
# Docker (or replace docker with podman)
docker load -i haritvahan-1.3.0-image.tar.gz
docker run -d --name haritvahan -p 8000:8000 -v hv-demo:/data haritvahan:1.3.0
# open http://localhost:8000
```

| Need | Command or address |
|---|---|
| Check it is running | http://localhost:8000/api/v1/health should show `"status":"ok"` |
| API documentation (if asked) | http://localhost:8000/api/docs |
| Start again from a clean state | `docker rm -f haritvahan && docker volume rm hv-demo`, then the `docker run` line again |
| Port 8000 already in use | Use `-p 8080:8000` and open http://localhost:8080 |
| No Docker on the laptop | From the repository: `make install`, then `make run` |

Do **not** start the live demo with `HV_READ_ONLY=1`: read-only mode disables "Add a car". Use it only for a public link.

On a fresh start, three studies are already loaded:

- `ST-LFP-CASE`, the case study;
- `ST-NMC811-VARIANT`;
- `ST-PT-SYNTHETIC`, the synthetic powertrain.

The case study's eleven scenarios are already calculated, and its baseline and domestic-cells Monte Carlo runs are ready. The Overview therefore shows the uncertainty strip immediately.

### 1.3 Browser set-up

- **Browser:** Chrome, full screen (F11), zoom 110% for a projector.
- **Theme:** Paper for a bright room, Night for a dark one (moon icon, top right).
- **Tabs:** open these in advance, left to right in demo order:

| Tab | Address |
|---|---|
| Overview | `http://localhost:8000/#/overview?study=ST-LFP-CASE` |
| Domestic cells network | `http://localhost:8000/#/inventory?study=ST-LFP-CASE&scenario=SC-DOMESTIC-CELLS` |
| Uncertainty | `http://localhost:8000/#/results?study=ST-LFP-CASE&tab=uncertainty` |
| Validation | `http://localhost:8000/#/validation?study=ST-LFP-CASE` |
| Cars | `http://localhost:8000/#/cars` |
| Export | `http://localhost:8000/#/methodology?study=ST-LFP-CASE` |

- **Terminal:** keep one open for the `reproduce.py` step, in the folder where downloads land.
- **Clean screen:** close notifications, chat apps and other windows.

---

## 2. The one-minute pitch

> India is building an EV industry, but the carbon numbers behind EV batteries usually come from global averages that ignore India's grid, where cells are actually made, and how good the data is.
>
> HaritVahan is an auditable life-cycle assessment workbench for EV battery packs. It adapts every calculation to Indian conditions, corrects CEA grid factors to delivered electricity, separates imported from domestic cells, and shows exactly how much of each result rests on Indian data versus global proxies.
>
> Our case-study LFP pack for two- and three-wheelers comes to 88.5 kg CO₂e per kWh with cells imported from China, as most packs are today. Because those cells and their materials are made in China, we say plainly that 95.7% of that number rests on global data. Then we move the supply chain to India. With Indian cells, Indian cathode material and Indian aluminium, 68% of the result rests on Indian data: the CEA grid, the notified intensities of all eight Indian smelters under the Carbon Credit Trading Scheme, the Ministry of Steel and an India-specific cathode study. And it shows something policy needs to hear: on today's coal-heavy supply, making it all in India raises the footprint by 31%. Localisation pays off only with clean power.
>
> Every number traces to a source page in four clicks. Every result reruns exactly, and it is validated against a published benchmark without tuning. We applied the same engine to ten popular cars sold in India: on today's grid, electricity decides whether an EV wins.

---

## 3. The five-minute demo

| Time | Screen | Do | Say |
|---|---|---|---|
| 0:00–0:30 | **Overview** | Point at the headline, the context chips under the top bar, the uncertainty strip and the provenance strip | "One LFP pack for e-2W/3W, assembled in India with cells imported from China. 88.5 kg CO₂e per kWh, cradle to gate, IPCC AR6. The context is always on screen: functional unit, boundary, CEA edition, method. 90% of Monte Carlo runs fall between 84.2 and 97.9. This strip says 95.7% rests on global proxies, because these cells are made in China. The 4.3% that is Indian is the pack's steel and stainless parts, from the Ministry of Steel and Jindal Stainless, and the trucks." |
| 0:30–1:30 | **Drill-down** | Click "Show how this total is built" → the "Material processing" row → "Graphite anode" → its source badge | "Any reviewer can challenge any number. Four clicks: the calculation, the stage, the graphite input with its original value of 387.6 g per cell and how it was converted, its provenance and pedigree scores, and finally the source: the EES 2025 paper, with the exact table each value came from." |
| 1:30–2:30 | **Made in India** (2nd tab: Overview on the "Made in India" scenario) | Show the provenance strip and the "Emission factors alone" line, then the network: the cell plant in Tamil Nadu, cathode material and aluminium arriving by road from Indian suppliers. Hover a node to light its path | "Now we make it in India: cells, cathode material and aluminium. The strip flips: 68% of the result rests on Indian data, and 45% is computed with Indian primary emission factors. The aluminium is the production-weighted intensity of all eight Indian smelters, notified under the Carbon Credit Trading Scheme. The result rises 31%, to 115.9, because India's grid, 0.889 after losses and the fuel chain, and its coal-powered smelters, 18.1 kg CO₂e per kg of aluminium, are carbon-intensive. Localisation pays off only with clean power: clean site supply for the cell plant alone brings domestic cells to 74.2." |
| 2:30–3:15 | **Uncertainty**, then **Validation** | Show the histogram and drivers, then the check grid and the benchmark card | "Data uncertainty is about −7% to +8%, with a fixed seed, so it reproduces exactly. Cell production energy drives 56% of it, and it is the first thing a cell plant could measure. Seventeen checks run on every version: 12 pass, 5 are warnings we show, none fail. We reproduced a published benchmark component by component. Materials agree within 1.2%, and the 10.5% gap is cell production energy. We explain the gap; we don't tune it away." |
| 3:15–4:30 | **Cars** | Show the strip. Switch "Charging electricity" to Rooftop solar, then back. Then click Add a car, drop the prepared card, show the check, click Add car | "The same engine on ten popular cars, cradle to grave. On today's grid the Hyryder hybrid and the petrol Swift are lowest. Every EV still beats the diesel Scorpio-N within 41,000 km. Switch to rooftop solar and every EV drops to 61–85 g/km, lowest by far: the grid decides. Any other car can be added in minutes, with sources and locators, and checked before it is saved. The ten curated results do not move." |
| 4:30–5:00 | **Export** (or the deck's last slide) | If time allows: download "Reproducible package (zip)" and run `python3 reproduce.py package.json`, which prints MATCH | "Every export reproduces its result: this script rebuilds 88.5 from the exported inputs and prints MATCH. Challenge any number. That's HaritVahan." |

If you are short of time, drop the export step and end on the Cars grid switch.

---

## 4. The ten-minute demo

Use the five-minute flow, and insert these where they fit:

1. **Study wizard (after the Overview, 45 s).**
   - **Do:** Studies → New study. Click through what to assess, name and context, and starting data. Drop a CSV with a mistake: the check shows the problem rows before anything is created. Then go to scenarios and review.
   - **Say:** "Nothing is stored until the last step, and every later change is a new immutable version."
2. **Provenance (after the drill-down, 45 s).**
   - **Do:** open Provenance (key 4): "Classes and mix", including "Where the emission factors come from", then "Proxy replacement plan".
   - **Say:** "Two lenses. The classes need Indian evidence for the quantity and the factor, so no exchange is Indian Primary yet. The second lens counts the emission factors alone. Every proxy has a written reason and names the Indian data that would replace it. This list is our data-acquisition plan, in order of impact."
3. **Scenario builder (after the network, 45 s).**
   - **Do:** open Scenarios (key 5) and change the CEA edition to v21.0. Under "Cell materials", choose "Made in India": domestic cells are selected with it, because imported cells bring their own materials. The change list shows the difference before saving. Save as a new scenario to see the before-and-after chart.
   - **Say:** "Every assumption has an owner and a confidence, and saving never overwrites."
4. **Sensitivity and scenario spread (30 s).**
   - **Do:** Results → Sensitivity (tornado), then Scenario spread.
   - **Say:** "Data uncertainty and scenario choice are kept apart. The scenario range, 73.7 to 115.9, is far wider than the data uncertainty."
5. **Inside a car (45 s).**
   - **Do:** Cars → "Inside a car". Click the traction battery node, then the End of life tab and its recyclability rings.
6. **API (20 s, for technical juries).**
   - **Do:** open http://localhost:8000/api/docs.
   - **Say:** "Everything in the interface is a documented API with JSON Schema contracts. 59 operations, all tested."

---

## 5. Exact click paths

**Four clicks from the headline to the source**

1. On the Overview, click **Show how this total is built**. The drawer shows the formula, the stage table and the reconciliation.
2. Click the **Material processing** row. The drawer now lists the 12 exchanges in that stage.
3. Click **Graphite anode active material**. The evidence drawer shows the quantity (original 387.6 g per cell, converted to 1.011 kg per kWh), the factor, the contribution, the Global Proxy reason, and the pedigree scores with their spread.
4. Click the **source badge**. The source drawer shows SRC-EES-2025-LFP with every value used, its locator and where it is used.

Press **Esc** to close. A shortcut is to click any node in the supply-chain network: it opens the same evidence drawer.

**Switch to domestic cells.** Use the Scenario switcher in the top bar → "Domestic cell manufacturing (India grid)". Every page follows the selected scenario.

**Search.** Ctrl K, then type "CEA", "graphite" or "BWMR".

**Run a fresh Monte Carlo** (only if asked). Results → Uncertainty → run with 10,000 runs and seed 20261216. You get the same numbers every time.

**Reproduce the benchmark.** Validation → benchmark card → **Reproduce**. It shows anode, cathode and remainder within 1.2%, and cell production energy as the gap.

**Cars controls**

- **Charging electricity:** Today's grid, Decarbonising grid, Rooftop solar.
- **Lifetime distance:** 1, 1.5, 2 or 2.5 lakh km.
- **Payback curve:** the picker in "lifetime curves" chooses the comparison car.
- **Probability grid:** shows how often each EV is lower than each other car.

**Add a car**

1. Cars → **Add a car**.
2. Either drop the prepared JSON card on "Have a car card? Drop it here", which goes straight to the check, or fill in the four steps: the car, sources, figures, check and add.
3. On the check, point at the g CO₂e/km, the rank ("5th lowest of 11"), the dot strip and the phase split, then click **Add car**.
4. The new car is selected and marked **Added**. To remove it, open the "Sources and method" tab → **Remove this car** → **Remove car**.

**Export and reproduce**

1. Methodology & Export (key 8) → **Reproducible package (zip)**.
2. In the terminal:

```bash
unzip -o haritvahan_ST-LFP-CASE_v1_SC-BASELINE_package.zip -d pkg && cd pkg
python3 reproduce.py package.json      # prints the rebuilt total, the reported total and MATCH
```

**Keyboard shortcuts**

| Key | Section | Key | Section |
|---|---|---|---|
| 1 | Overview | 6 | Results |
| 2 | Studies | 7 | Validation |
| 3 | Inventory | 8 | Methodology & Export |
| 4 | Provenance | 9 | Cars |
| 5 | Scenarios | Ctrl K | Search |

---

## 6. Numbers to know by heart

**The battery pack (LFP, e-2W/3W, assembled in India)**

| What | Number |
|---|---|
| Baseline result | **88.5 kg CO₂e per kWh** of nominal pack energy, cradle to gate, GWP100 (IPCC AR6), cells imported from China |
| Monte Carlo | Median 90.6; 90% of runs 84.2–97.9; CV 4.6%; 10,000 runs; seed 20261216 |
| Provenance, baseline | 0% Indian Primary, 4.3% Indian Adapted (pack steel and stainless from Indian data, road freight), 95.7% Global Proxy |
| Provenance, domestic cells | 34.7% Indian Adapted |
| Provenance, Made in India | 68.0% Indian Adapted, 32.0% Global Proxy; emission factors alone: 45.4% Indian Primary, 22.7% Indian Adapted |
| Largest inputs | Cell-plant electricity in China 21.8, graphite anode 20.5, LFP cathode 14.4: together 64%, all global proxies |
| By stage | Material processing 64.6 (73.1%), cell and component manufacture 23.3 (26.4%), inbound freight 0.5 (0.5%) |
| Top uncertainty driver | Cell production energy, 37.5 kWh per kWh (range 30–55): ρ 0.73, 56% of the variance |
| Domestic cells | 100.0 (+13.1%); Monte Carlo 94.9–113.1 |
| Made in India (cells, cathode material, aluminium) | 115.9 (+31.1%); Monte Carlo 109.5–131.7 |
| Low-carbon site (assumption) | 74.2 (−16.1%) |
| Natural graphite | 73.7 (−16.6%) |
| 20% recycled aluminium and steel | 85.8 (−3.0%) |
| CEA editions (domestic cells) | v22.0: 100.0; v21.0: 101.7; v20.0: 102.6 |
| End of life at BWMR 90% | Core total unchanged at 88.5; net −6.5 credit reported beside it |
| NMC811 variant | 96.3 |
| Validation | 17 checks: 12 pass, 5 warnings, 0 fail |
| Benchmark (EES 2025 LFP cell, Germany) | Ours 78.7 vs 71.2 (+10.5%); materials within 1.2%; the gap is cell production energy |
| Cell-level result vs corridors | 82.8 against LFP corridors of 54–69 and 31–71: above both, explained, not adjusted |

**Electricity**

| What | Number |
|---|---|
| CEA editions | v22.0 (FY 2025-26) 0.675; v21.0 0.710; v20.0 0.727 t CO₂/MWh, generation side |
| Delivered India factor | 0.889 kg CO₂e/kWh = 0.675 ÷ (1 − 0.177) + methane and nitrous oxide + 7.89% fuel chain |
| China factor | 0.5366 kg CO₂/kWh (MEE/NBS 2022); 0.581 with the same additions |
| Losses | 17.7% all-India T&D; 3.55% transmission only (high-voltage plant) |

**Indian data in the model (ADR-0016)**

| What | Number |
|---|---|
| Indian aluminium (CCTS baselines, FY 2023-24) | Smelters 16.20 (8 plants, 13.89–20.55) + refining 0.985 × 1.947 t alumina per t = **18.12 kg CO₂e/kg**; global dataset for the imported can 13.8 |
| Indian steel (Ministry of Steel) | 2.54 kg CO₂/kg, national average FY 2023-24; worldsteel global 2.18 |
| Indian stainless (Jindal Stainless FY 2024-25) | 1.85 (Scope 1+2) + 0.48 (upstream Scope 3) = 2.33 kg CO₂e/kg; range up to the global 7.0 |
| Indian LFP cathode (Verma et al. 2026) | 27.6 kg CO₂e per kWh of pack ÷ 1.999 kg = 13.81 kg CO₂e/kg; global dataset 7.6 |
| Register | 80 sources, 407 values; 13 CCTS plants, each with output and intensity |

**The cars**

| What | Number |
|---|---|
| Lifetime | 1,50,000 km at 12,000 km a year (adjustable from 1 to 2.5 lakh km) |
| Grid settings | Today 0.889; decarbonising 0.721; rooftop solar 0.041 kg CO₂e/kWh |
| Lowest on today's grid | Hyryder hybrid 153 and Swift petrol 155 g/km; best EV, the Windsor, 185 |
| Highest | Scorpio-N diesel 334 g/km |
| EVs on rooftop solar | 61–85 g/km |
| Payback against the diesel SUV | Every EV within 41,000 km; the Windsor in about 8,000 km |
| Production share for EVs | About 29% of lifetime emissions; the battery alone about 14% |
| Recyclability | 7.7–7.9 out of 10 |

**The build**

| What | Number |
|---|---|
| Evidence | 80 source records, 407 values with locators, 22 emission factors (5 of them Indian), 32 exchanges in the LFP case, 12 scenarios, 10 benchmark records |
| Tests | 264 automated tests: 212 Python, 20 browser, 32 front-end |
| Interfaces | 59 API operations, 25 JSON Schemas |
| Documentation | 16 architecture decision records, 30 screenshots |

---

## 7. Words to use, words to avoid

| Say | Avoid | Why |
|---|---|---|
| "screening estimate" (cars) | "verified result", "accurate" | The car figures come from public specifications and templates |
| "blended framework" | "Indian database", "Indian data" for proxies | 95.7% of the baseline is global proxies |
| "Global Proxy", "Indian Adapted" | "estimated", "approximate" | Our classes have precise definitions |
| "cradle to gate, per kWh of pack" | "the battery's footprint" with no unit | Every number needs its functional unit and boundary |
| "the gap is explained, not tuned" | "we matched the benchmark" | We did not match it; we explained a 10.5% gap |
| "excluded and flagged, never zero" | "we ignored it" | X20 is a declared gap |
| "built with an AI assistant; no AI runs inside the app" | "our AI calculates", "AI-powered LCA" | Results come only from the deterministic engine |
| "on today's grid" (when saying EVs lose) | "EVs are worse" | The grid setting reverses the conclusion |

---

## 8. Likely jury questions, with answers

Each answer is short enough to say in 20–40 seconds. **Show** names what to open on screen if there is time.

### 8.1 Problem, relevance and users

**Q1. What problem does this solve, in one sentence?**
EV battery footprints used in India are global averages with no data-quality context. HaritVahan gives an India-adjusted number, shows how much of it rests on Indian data, and lets anyone trace, rerun and challenge it.

**Q2. Who would use it?**
- Battery pack and EV makers looking for hotspots and testing sourcing choices before committing.
- Cell manufacturers and investors deciding where to build and how to power a plant.
- Policymakers and testing agencies such as MHI and ICAT comparing domestic manufacturing, grid editions and recycling targets.
- LCA researchers who need a reproducible model.
- Reviewers who need an audit trail.

**Q3. Why battery packs for two- and three-wheelers?**
That was the scope declared in our Round 1 abstract. Most electric vehicles sold in India are two- and three-wheelers, and LFP is common in them. The model is general: a four-wheeler pack or another chemistry is a new product system made from data, not new code.

**Q4. What is the single most useful insight for India?**
Making cells in India on today's grid raises a pack's footprint by 12.8%, because India's delivered grid factor is higher than China's published one. Domestic cell plants need clean power to deliver a climate benefit: with a low-carbon supply the same pack drops 15.8%. Graphite sourcing is an equally strong lever (−16.3%). Show: Overview scenario outlook, or Results → Scenario spread.

**Q5. How does this help the "Green Auto India" goal?**
It gives industry and government a common, transparent way to measure the carbon cost of EV batteries made for India. It also shows which Indian data, if collected, would improve the number most. The proxy replacement plan is literally a ranked data-acquisition plan.

### 8.2 LCA method and scope

**Q6. What is your functional unit and boundary?**
1 kWh of nominal battery-pack energy, cradle to gate. That covers raw materials, material processing, cell and component manufacture, pack assembly, and inbound freight to the pack plant gate in Tamil Nadu. Use, maintenance and charging are outside the core. End of life is a separate extension that is never added to the total. Show: Methodology boundary diagram.

**Q7. Why cradle to gate, not cradle to grave?**
Use-phase emissions depend on the vehicle, how it is driven and the grid it charges from, so they are not a property of the pack. We follow the abstract's declared scope. For a full life cycle we built the cars comparison, which is cradle to grave and uses the pack results inside it.

**Q8. Which impact method?**
GWP100 with IPCC AR6 factors (CO₂ 1, fossil methane 29.8, N₂O 273). Only climate change is covered; other categories need inventory data we don't have yet.

**Q9. Do you follow ISO 14040/14044?**
We follow its four phases: goal and scope, inventory, impact assessment and interpretation. That includes declared cut-offs, logged exclusions, uncertainty and limitations. It is not a certified or critically reviewed ISO study; that needs an independent review panel, which would be a natural next step.

**Q10. Why not use ecoinvent, SimaPro or openLCA?**
No licensed database was used, as the brief allows, so everything is open and re-checkable. We built a native engine that is fully transparent and unit-tested. It sits behind an adapter with a slot for Brightway or openLCA with licensed background data (ADR-0004 and ADR-0005).

**Q11. How do you handle missing data?**
It is never treated as zero. Pack-assembly electricity has no traceable open value, so it is excluded with a warning, listed in results and exports, and named as the first data target. Choosing rail freight, which has no Indian factor, makes the road legs unresolved instead of inventing a number.

**Q12. What did you exclude, and why?**
There are four logged exclusions. Three fall under the 1% cut-off and together are 0.9% of the pack's mass: carbon black on both electrodes, and thermal insulation. The fourth is a design exclusion: liquid coolant, because the representative pack is air-cooled. Each has a reason and appears in every export. Show: Results or Methodology exclusions list.

### 8.3 Data, sources and provenance

**Q13. Where does your data come from?**
80 source records:

- CEA editions;
- India's GHG Emission Intensity Target Rules 2025 (all 8 aluminium smelters and 5 refineries), the Ministry of Steel, Jindal Stainless's ESG factsheet and NALCO's statutory environmental statement;
- IPCC guidelines and reports;
- peer-reviewed battery LCAs (EES 2025, Degen 2023, an India-specific study by Verma et al. 2026, and others);
- industry reports for aluminium, copper and steel;
- GLEC freight factors and Indian road factors;
- BWMR 2022;
- manufacturer specifications and road tests for the cars.

Each value has a page or table locator. Show: Provenance → Source register.

**Q14. How do you stop unsourced or made-up numbers getting in?**
By construction. The build script can only read a value from the register by its key, so an unsourced number has nowhere to come from. Continuous integration rebuilds the data on every push and fails if it differs. Every number in the interface drills down to its source.

**Q15. What do Indian Primary, Indian Adapted and Global Proxy mean?**
- **Indian Primary:** a traceable Indian measurement for both the quantity and the factor.
- **Indian Adapted:** a global value adjusted with a documented Indian parameter, keeping the original.
- **Global Proxy:** a global value used because no defensible Indian one exists, with a written reason and the future data that would replace it.

Nothing is Indian Primary by default.

**Q16. 95.7% Global Proxy in the baseline: isn't that a weakness?**
It is where the baseline's emissions happen. In the baseline the cells, their materials and their electricity are made in China, and relabelling Chinese production as Indian would be the real weakness. Everything that happens in India already uses Indian data: the pack steel and stainless parts (Ministry of Steel, Jindal Stainless) and the road freight. When we move the supply chain to India in the Made-in-India pathway, 68% of the result rests on Indian data. That includes the CCTS intensities of all eight smelters, the CEA grid and an India-specific cathode study. Most tools would show one number with no qualification. We also show which three inputs make up 64% of the baseline, and the Indian data that would replace each. When that data arrives it is a register entry, not a code change, and the shares update themselves.

**Q17. How are provenance shares calculated?**
By contribution, not by counting rows. Each factor component's contribution is assigned to the least India-specific of its own class and its exchange's class. An Indian electricity input therefore still shows its global fuel-chain part as a proxy (ADR-0007).

**Q18. What is the pedigree matrix?**
A standard data-quality score from ecoinvent (Weidema et al. 2013). It rates reliability, completeness, and temporal, geographical and technological fit from 1 to 5. The scores set the width of each input's uncertainty distribution. For example, the graphite quantity scores 2, 3, 1, 4, 2, which gives a spread of ×/÷ 1.12 at 95%. Show: Provenance → Pedigree matrix.

**Q19. How would you get Indian primary data?**
Through ICAT and industry partners:

- metered energy from a cell plant (the biggest driver);
- anode-graphite and cathode supplier data;
- metered pack-assembly energy;
- an Indian rail freight factor.

The importer accepts CSV or JSON with sources and provenance, and checks every row before anything is stored.

### 8.4 India adaptation and electricity

**Q20. How did you adapt the CEA grid factor?**
CEA publishes generation-side CO₂ only. We make three corrections:

1. divide by (1 − 17.7%) for transmission and distribution losses;
2. add methane and nitrous oxide from coal combustion (IPCC 2006 ratios);
3. add 7.89% for the upstream fuel chain.

That turns 0.675 into 0.889 kg CO₂e per delivered kWh. Each correction is a separate component with its own source, and nothing is double counted. Show: the electricity drawer from the Overview, or Scenarios → India electricity model.

**Q21. Why does the CEA edition matter?**
The factor changes every year: 0.727, then 0.710, then 0.675. With cells made in India the result moves from 102.6 to 101.7 to 100.0. A study that doesn't state its edition can't be compared or reproduced.

**Q22. Why is making cells in India worse?**
On today's grid, India's delivered factor (0.889) is higher than China's published national average (0.537, or 0.581 with the same additions). Cell manufacturing uses about 37.5 kWh per kWh of cells, so the grid dominates. The policy message is that domestic cell plants need renewable power to deliver a climate benefit. The low-carbon-site scenario shows −15.8%.

**Q23. Isn't the China factor uncertain too?**
Yes. We use China's published 2022 national average as published, without adding transmission losses, because it is published for consumption-side accounting. We flag it for verification. It is a Global Proxy with a pedigree spread, and its grid factor appears among the sensitivity drivers.

**Q24. Why is the corrected factor so much higher than CEA's number?**
The corrections add about 32%: losses about 21%, the fuel chain about 8%, and methane and nitrous oxide under 1%. With domestic cells, using the uncorrected factor would understate the result by about 8% (92.0 against 100.0). The workbench shows that comparison as a scenario.

### 8.5 Results: the battery pack

**Q25. Is 88.5 kg CO₂e/kWh reasonable compared with the literature?**
It is higher than many published LFP figures. Our cell-level part (82.8) sits above the LFP corridors of 54–69 and 31–71. The reason is cell production energy: 37.5 kWh per kWh, all modelled as electricity, on coal-heavy grids. The validation reports this as "explained, not adjusted". Show: Validation → corridor plot.

**Q26. What drives the result?**
Three inputs make up 64%: cell-plant electricity in China (21.8), the graphite anode (20.5) and the LFP cathode (14.4). By stage, material processing is 73%, cell manufacture 26% and freight under 1%.

**Q27. How does NMC811 compare?**
96.3 against 88.5 for LFP, per kWh. The comparison warns that the chemistries differ, and it would block if the functional unit, boundary or method differed.

**Q28. Why is freight so small?**
Sea freight is very efficient per tonne-km, and a kWh of cells weighs only a few kg. The cells' sea leg is about 6,000 km and the road legs 100–500 km. All distances are labelled assumptions with ranges.

**Q29. What does end of life change?**
At the BWMR 90% recovery target, recycling itself adds 6.6 kg CO₂e per kWh, and recovered aluminium and steel avoid 13.2, a net −6.5. It is reported beside the total and never subtracted, so cradle-to-gate results stay comparable. Copper, active materials and stainless steel are listed as not credited, because no open secondary factor exists. Show: Results → End of life (separate).

### 8.6 Uncertainty and validation

**Q30. How do you compute uncertainty?**
- **Spreads:** each input's pedigree scores give a lognormal spread; where a source gives bounds we use a triangular or uniform range with a written justification; inputs with no evidence are held fixed and listed.
- **Monte Carlo:** 10,000 runs with a fixed seed, each factor drawn once per run and shared.
- **Drivers:** Spearman rank correlation identifies them.

**Q31. Why a fixed seed?**
So anyone gets exactly the same distribution. The seed, run count and input hash are stored with every run, and a test checks reproducibility.

**Q32. What is the difference between uncertainty and scenario spread?**
Uncertainty is what we don't know about the data: 84.2–97.9 for the baseline. Scenario spread is the result of choices, such as where cells are made: 73.7–115.9. Merging them would hide the decision-relevant part, so they are always on separate charts.

**Q33. Which input matters most for uncertainty?**
Cell production energy explains about 56% of the variance (ρ 0.73), and 74% when cells are made in India. Metered energy from one cell plant would narrow the range more than anything else.

**Q34. How do you validate the model?**
- **17 automated checks** on every version: units, mass balance, provenance completeness, cut-off, grid direction, monotonicity, electricity accounting, reconciliation, end-of-life separation and more.
- **A benchmark reproduction** against a published cell.
- **Plausibility corridors.**
- **Golden regression results** for 3 product systems × 12 scenarios.

**Q35. Tell us about the benchmark.**
We ran our model with the EES 2025 LFP cell's own settings: German grid, same graphite blend, cell scope. Anode, cathode and the remaining materials agree within 1.2%. The whole 10.5% gap is cell production energy: we use 37.5 kWh per kWh from Degen et al. 2023, which gives 17.7 against their 9.8. We report that rather than tuning. Show: Validation → Reproduce.

**Q36. What are the five warnings?**
1. One unresolved input (pack-assembly electricity).
2. Logged exclusions for review.
3. Published factors that used different GWP sets.
4. The cell result above two literature corridors.
5. The 10.5% benchmark gap.

All are explained findings, not errors.

### 8.7 The cars comparison

**Q37. How did you choose the ten cars?**
By FY2026 and calendar-2026 sales:

- the five best-selling electric cars from five different brands (at most five, as asked);
- the best-selling petrol, diesel and CNG cars;
- the two best-selling strong hybrids.

Sales only chose the cars; no result depends on them.

**Q38. Your results show EVs worse than a petrol hatchback. Are you against EVs?**
No. The result shows what decides the comparison: electricity. On today's grid, with real-world consumption, the Hyryder hybrid (153) and Swift (155) are lower than our EVs (185–254). Our EVs are mostly compact SUVs and crossovers with 38–61 kWh batteries. Every EV beats the diesel SUV within 41,000 km. On rooftop solar every EV is lowest by far (61–85). The lesson is to decarbonise charging and battery manufacturing, which is exactly what India's grid trajectory and rooftop-solar programmes do. Show: Cars, switch Charging electricity.

**Q39. ICCT says Indian EVs emit 19–34% less than petrol cars. Why do you differ?**
- **Grid over time:** studies like ICCT's typically model the grid as it decarbonises over the car's life. Our default holds today's grid constant; our decarbonising setting narrows the gap and solar reverses it.
- **Car size:** we compare the actual best-sellers, a small petrol hatchback against compact electric SUVs, not cars of the same size.
- **Electricity at the plug:** we include grid losses, the fuel chain and 88% charging efficiency.
- **Real-world consumption:** we use measured figures, not claimed ones.

Every one of these settings is visible and changeable.

**Q40. How do you get real-world consumption?**
- **Measured:** the mean of an independent instrumented test (mostly Autocar India) and the owner-reported average where both exist.
- **Estimated:** where neither exists, the claimed figure divided by the average claimed-to-real ratio of the other cars of the same kind (1.39 for EVs), flagged as an assumption.

**Q41. How is the battery of each EV counted?**
Pack kWh × our own engine's pack result (LFP 88.5 or NMC811 96.3 per kWh), with its Monte Carlo range and a car-pack overhead of 0.95–1.25 in the uncertainty runs. The cars module reuses the battery engine.

**Q42. What is the recyclability index?**
10 × the mass recovered as material at end of life ÷ kerb mass, at Indian recovery rates today: steel 95%, aluminium 90%, copper 85%, plastics 15%, glass 20%, and the traction battery at the BWMR minimum of 90%. Energy recovery doesn't count. The cars score 7.7–7.9; EVs score slightly higher because of their recoverable battery.

**Q43. How reliable are the car numbers?**
They are screening estimates, and the app says so on every view. Component masses come from generic templates scaled to kerb weight, not teardowns, and one assembly figure is used for every maker. The model checks itself every run:

- the petrol hatchback's material split against ICCT's average Indian hatchback;
- the body share of 50–90%;
- phases that add up to the total.

The Monte Carlo gives each EV a probability of being lower than each other car.

**Q44. Why does the MG Windsor use a Chinese kerb weight?**
MG does not publish a kerb weight for the Windsor in India. We used its Chinese sister model (Baojun Yunduo), classed as a Global Proxy, with a range of 1,450–1,650 kg. It is documented on the Sources tab.

### 8.8 Adding a car

**Q45. Can a user add a new car?**
Yes, in four steps: the car, its sources, its figures with units and locators, then a check that previews the result before saving. Or drop a JSON car card. Show: Cars → Add a car.

**Q46. What stops someone adding bad data?**
- **Checks before saving:** plausible ranges, unit checks, a unique name, and the body-share check.
- **Pending review:** new sources start as Pending approval.
- **Clear marking:** the car is marked "Added" everywhere.
- **No knock-on effects:** added cars never change the curated ten, because each draws its own random inputs, and tests check this.
- **A record:** the audit log keeps every add and removal.

### 8.9 Technology, architecture and security

**Q47. What is the technology stack?**
- **Engine:** Python 3.13 with Pydantic and NumPy.
- **API:** Starlette and uvicorn, with SQLite.
- **Interface:** React 19 and TypeScript, built with esbuild, with hand-built SVG charts.
- **Delivery:** Docker or Podman, and GitHub Actions for continuous integration.

Vercel and Netlify configurations are included. No proprietary services are used.

**Q48. How is it structured?**
As a modular monolith. The science package has no web or storage code and is unit-tested on its own; the API orchestrates and stores; the interface talks only to the versioned API. There are 59 API operations with JSON Schema contracts checked in tests.

**Q49. How do you guarantee reproducibility?**
- Immutable versions and runs, which database triggers enforce.
- An input hash on every run.
- A fixed Monte Carlo seed.
- Exports built from the saved snapshot, with `reproduce.py`, which rebuilds the total and prints MATCH.

**Q50. How is it tested?**
- **264 automated tests on every push:** domain, API, contracts, regression against golden results, security and performance (212), browser journeys in Chrome (20) and front-end units (32).
- **The brief's mandatory scientific tests** are all automated.

**Q51. Security and privacy?**
There is no personal data. The app has:

- a content-security policy with no inline scripts or external CDNs, plus security headers;
- a 2 MiB upload limit;
- a read-only mode for public demos and an optional token for edits;
- a non-root container user;
- a test that fails if a credential is committed.

**Q52. Does it scale?**
- **Calculation:** deterministic results are instant, and 10,000 Monte Carlo runs take under a second locally. Performance budgets are tested at 1,000 exchanges.
- **Data:** new data is a register entry, not code.
- **Deployment:** the same app runs on a laptop, in a container or serverless. SQLite suits a team workbench; the storage layer is separate, so a server database could replace it.

**Q53. Does it work offline?**
Yes. The container includes everything: fonts, data and charts. No internet is needed.

### 8.10 AI

**Q54. Where is the AI in your solution?**
We used an AI assistant, Claude by Anthropic, to build it: code, tests, documentation, research compilation and the deck. We disclose this in the README and the methodology. Inside the application there is no AI by design: an LCA result must be deterministic, reproducible and auditable. Every number comes from the engine and every input has a locator a person can verify. The narrative summary is filled from templates with citations (ADR-0011).

**Q55. How did you make sure AI didn't invent data?**
The register rule. A value can only enter the model with a source record and a locator. The build script reads values only by key, and continuous integration fails on drift. Any figure can be opened and checked against its source page, and we invite the jury to try.

**Q56. Could AI be added later?**
Yes, where it helps a person without replacing evidence:

- extracting candidate values from documents for a reviewer to verify;
- citation-grounded summaries;
- answering questions through the documented API.

Results would still come only from the deterministic engine.

### 8.11 Scalability, adoption and business

**Q57. How would this be adopted?**
- **Testing agencies:** an agency such as ICAT could host a reference instance with a shared register, and add Indian primary data from industry partners under agreed licences.
- **Companies:** they could run their own instance with confidential supplier data.
- **The public and researchers:** read-only mode suits public results.

**Q58. Can it extend to other chemistries, four-wheelers or sodium-ion?**
Yes. A product system is data: a new pack is a set of exchanges with sources. The register already holds an EES 2025 paper that benchmarks sodium-ion cells. A sourced sodium-ion inventory would be added the same way.

**Q59. What is the business model?**
Not decided yet; the team has not chosen a code licence. Natural options:

- an open core for research and policy use;
- paid services for industry: supplier-data onboarding, custom product systems and review support;
- a hosted instance for agencies.

**Q60. Is it compatible with the EU Battery Regulation's carbon footprint declaration?**
Not directly. That declaration uses a different functional unit (energy delivered over the battery's service life) and its own calculation rules. Our features allow a lifetime-throughput normalisation once lifetime and duty-cycle assumptions are sourced. The evidence trail and provenance would carry over.

### 8.12 Limitations, honesty and next steps

**Q61. What are the main limitations?**
- 95.7% of the imported-cell baseline rests on global proxies, because it is made in China; even the Made-in-India pathway keeps 32% (graphite, copper foil, electrolyte, separator).
- Pack-assembly energy is unresolved.
- The powertrain is synthetic, a schema demonstration only.
- The result is above the literature corridors, for an explained reason.
- There is no licensed database.
- The China grid factor and one corridor are secondary sources.
- The car figures are screening estimates.
- Only GWP100 is covered.

All of these are on screen and in every export. Show: deck slide 17, or Methodology → limitations.

**Q62. What would you do with six more months?**
1. Replace the top three proxies with Indian data through ICAT and industry partners. An Indian pack teardown and metered cell-plant energy would make the first exchanges Indian Primary, and footprints from Indian graphite, electrolyte and foil makers would complete the Made-in-India pathway.
2. Close the gaps: pack-assembly energy, a sourced powertrain bill of materials, Indian rail freight.
3. Add a Brightway or openLCA adapter and more impact categories.
4. Take the cars from screening to full study (teardown masses, maker-specific assembly, battery replacement), and add four-wheeler packs and more chemistries.

**Q63. What was the hardest part?**
Suggested answers. Each member should say it in their own words:

- **Accounting traps:** generation-side against delivered electricity, and container-km against tonne-km freight.
- **Data:** finding open, citable data at all.
- **The benchmark:** resisting the temptation to tune it until it matched.

**Q64. Why the name HaritVahan?**
हरित वाहन means "green vehicle" in Hindi.

### 8.13 Team and process

**Q65. Who did what?**
Each member answers in one sentence about their own part. Prepare this before the finale.

**Q66. How did you keep the work consistent?**
- **Written requirements:** `agents.md` and `features.md`.
- **Decision records:** 16 of them, for every hard-to-reverse choice.
- **Work orders** for each module.
- **Contracts and tests** that fail when something drifts.

**Q67. What changed from Round 1?**
Two tools, both recorded with reasons:

- a React workbench instead of Streamlit or Dash (ADR-0006);
- our own engine behind an adapter instead of openLCA or Brightway, because no licensed database was used (ADR-0004 and ADR-0005).

We also added the cars comparison and "Add a car" at the team's request, and, just before the finale, a large set of Indian data with the Made-in-India pathway (ADR-0016).

### 8.14 Indian data and the Made-in-India pathway

**Q68. Which Indian data does the model actually use?**
- **Grid:** CEA's CO₂ baseline database (three editions), corrected with all-India losses (CEA via RBI and the Ministry of Power).
- **Aluminium:** the GHG Emission Intensity Target Rules 2025 (MoEFCC, G.S.R. 739(E)). These give each of the 8 smelters and 5 refineries its FY 2023-24 output and intensity. We take production-weighted means and link them with NALCO's alumina consumption, 1,947 kg per tonne, from its statutory environmental statement.
- **Steel:** the Ministry of Steel's national average, 2.54 t CO₂ per tonne of crude steel.
- **Stainless steel:** Jindal Stainless's assured FY 2024-25 inventory.
- **Cathode material:** an India-specific LCA of LFP cathode material on the Indian grid (Verma et al. 2026).
- **Road freight:** India GHG Program truck factors.

Show: Provenance → Source register, filter on India.

**Q69. Why is Indian Primary still 0%?**
Indian Primary needs Indian evidence for both the quantity and the factor. Our factors are now largely Indian, but every quantity still comes from a published cell or pack design: the EES 2025 cell bill of materials and the BatPaC pack proportions. Calling those Indian measurements would be false. The second lens shows what the factors alone contribute: 45.4% of the Made-in-India result is computed with Indian Primary factors. An Indian teardown bill of materials or metered cell-plant energy would make the first exchanges Indian Primary.

**Q70. Why is Made in India worse? Doesn't that undercut the PLI story?**
It sharpens it. On today's supply, Indian cathode material is made with coal-heavy grid electricity: 13.8 kg CO₂e/kg against 7.6 for the global dataset. Indian primary aluminium averages 18.1 against 13.8, because every Indian smelter runs on coal power. So localising raises the footprint by 31%. The policy lesson is that PLI-ACC plants need clean power: renewable supply contracts for cell and material plants. The workbench lets anyone test that. Clean site supply for the cell plant alone brings domestic cells from 100.0 to 74.2.

**Q71. Why are graphite, copper foil, electrolyte and separator still imported in the pathway?**
Indian makers exist or are planned for some of these: Epsilon and Himadri in synthetic graphite, Neogen in electrolyte. But none publishes a product footprint yet, so we keep the global data and say why. Each is a single register entry away from joining the pathway.

**Q72. Did the baseline change, and why?**
Yes, from 90.1 to 88.5. The pack steel and stainless parts come from Indian suppliers, so they now use Indian factors. Indian steel is slightly higher than the global average (2.54 against 2.18). Jindal Stainless, which melts 72% scrap, is lower than the global stainless average (2.33 against 7.0). The change is recorded in ADR-0016, and the regression fixtures were regenerated on purpose, not silently.

---

## 9. When something goes wrong

### 9.1 Handling tough questions

- **A judge doubts a number:** "Let's open it." Use the four-click drill-down. This is the product's strongest moment, so welcome it.
- **You don't know the answer:** say so, say where the answer would be (methodology, a decision record, the source register), and offer to follow up. Never guess a number.
- **A judge asks for a missing feature:** say whether it is on the roadmap, and how it would be added (usually a register entry or a new product system).
- **A judge challenges the EV result:** don't defend or attack EVs. Switch the grid setting and let the chart answer.

### 9.2 Technical recovery

| Problem | Fix |
|---|---|
| Page blank or "API did not respond" | Check http://localhost:8000/api/v1/health. If it fails: `docker restart haritvahan`, wait 10 s, reload |
| Something odd after rehearsals | Fresh start: `docker rm -f haritvahan && docker volume rm hv-demo`, then the `docker run` line |
| Port busy | Run with `-p 8080:8000` |
| Docker will not start | `make run` from the repository, or open the Vercel deployment if one is set up |
| Add a car shows a problem | Read the message (it names the step and field), click "Go to …", fix it, or drop the example card |
| Laptop fails completely | Present from the deck and the screenshots below |

### 9.3 Screenshots for each demo step

| Demo step | Screenshot in `docs/screenshots/` |
|---|---|
| Overview | `01-overview.png`, `21-overview-network.png` |
| Drill-down | `02-inventory-drawer.png` |
| Provenance | `03-provenance-mix.png`, `05-proxy-plan.png` |
| Made in India | `29-made-in-india-overview.png`, `30-supply-chain-made-in-india.png` |
| Network, baseline and domestic cells | `17-supply-chain-network.png`, `18-supply-chain-domestic.png` |
| Scenarios | `06-scenario-builder.png`, `11-results-spread.png` |
| Uncertainty and sensitivity | `09-results-uncertainty.png`, `10-results-sensitivity.png` |
| Validation | `12-validation.png` |
| Export | `13-methodology-export.png` |
| Wizard and import check | `19-new-study-wizard.png`, `20-import-check.png` |
| Cars | `22-cars-compare.png`, `23-cars-inside.png`, `25-cars-end-of-life.png` |
| Add a car | `27-cars-add-figures.png`, `28-cars-add-check.png` |

---

## Appendix: example car card for rehearsal

This card uses **made-up figures** for a fictional car, "Example Motors City EV". Use it only to rehearse the drop-and-check flow; for the jury, use a card filled from a real car's published figures. Save it as `example-car-card.json`.

```json
{
  "card_version": 1,
  "powertrain": "BEV",
  "brand": "Example Motors",
  "model": "City EV",
  "variant": "30 kWh",
  "segment": "Compact hatchback",
  "chemistry": "LFP",
  "tyre_size": "195/60 R15",
  "sources": [
    {"ref": "S1", "title": "City EV specifications", "publisher": "Example Motors India", "year": 2026,
     "url": "https://example.com/city-ev", "kind": "manufacturer"},
    {"ref": "S2", "title": "City EV road test", "publisher": "Example Motoring", "year": 2026, "kind": "road_test"}
  ],
  "figures": {
    "kerb_kg": {"value": 1250, "unit": "kg", "source": "S1", "where": "Specifications: weights"},
    "battery_kwh": {"value": 30, "unit": "kWh", "source": "S1", "where": "Battery and charging"},
    "motor_kw": {"value": 82, "unit": "PS", "source": "S1", "where": "Performance"},
    "claimed": {"value": 320, "unit": "km", "source": "S1", "where": "Range (MIDC)", "cycle": "MIDC (ARAI)"}
  },
  "real_world": [
    {"value": 6.8, "unit": "km/kWh", "source": "S2", "where": "Efficiency, mixed loop", "label": "Road test"}
  ]
}
```

On today's grid over 1.5 lakh km, this card previews at **194 g CO₂e/km, 5th lowest of 11**. Remove the car after rehearsing (Sources and method → Remove this car), or start the container afresh.
