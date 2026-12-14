# ADR-0014: A cars section: screening life-cycle comparison of popular cars sold in India

**Status:** accepted. Adds a ninth navigation section, departing from the eight in agents.md §7.1 at the team's request. Nothing in the battery-pack workbench changes.

**Context.** features.md lists a full cradle-to-grave vehicle LCA, including an ICE/hybrid/BEV comparison, as P2 work. It needs "a new scope decision, data/licence review, and methodology approval" first. The team asked for exactly this. They wanted the same analysis run on the most popular electric cars in India (at most five, from different brands), set against the most popular combustion cars and strong hybrids, shown graphically in its own section, assessed component by component, and given a recyclability index out of 10 at end of life. This record is the scope decision and the method; the licence review is the source register entries (all public specifications, road tests and published factors, cited with attribution and no text reproduced).

agents.md also says a modelled result must never be labelled a verified commercial-vehicle result. The cars here have no public manufacturer LCAs, and their component masses come from generic templates, so every figure is a screening estimate.

**Decision.**

*Which cars.* Five battery-electric cars from five brands, chosen by FY2026 and calendar-2026 sales: MG Windsor EV, Tata Nexon EV 45, Mahindra XEV 9e, Maruti e Vitara and VinFast VF 6. They are compared with the best-selling petrol car (Maruti Swift), diesel car (Mahindra Scorpio-N) and CNG car (Maruti Ertiga), and with the two best-selling strong hybrids (Toyota Innova Hycross and Urban Cruiser Hyryder). Sales figures are used only to choose the cars and are shown only as the reason for each choice. agents.md drops sales dashboards, and no result depends on sales.

*Unit and boundary.* The unit is 1 km driven, averaged over the car's lifetime distance (g CO₂e/km); the lifetime total (t CO₂e per car) is also reported. The default lifetime is 1,50,000 km at 12,000 km a year. The page offers 1, 1.5, 2 and 2.5 lakh km, and the API accepts 50,000 to 4,00,000 km.

| Phase | What is counted |
|---|---|
| Battery | HaritVahan's own pack results per kWh (LFP 90.1, NMC811 97.7 kg CO₂e/kWh, with their Monte Carlo ranges) applied to each car's pack. Hybrid packs are counted by mass. |
| Rest of production | Materials of every component (generic templates scaled to kerb weight; the glider takes the remainder), plus assembly energy from Maruti Suzuki's reported Scope 1+2 per vehicle. |
| Driving | Petrol, diesel and CNG are counted well to wheel (IPCC 2006 combustion factors plus fuel supply; petrol is E20). Electricity is counted at the plug, including charging losses (88% efficiency) and grid losses. |
| Maintenance | Replacement tyres, 12 V batteries, engine oil and fluids. |
| End of life | A recyclability index and an avoided-burden credit for steel and aluminium, both reported separately and never subtracted from the totals. |

Roads, chargers, battery replacement, inbound logistics and impact categories other than GWP100 are excluded and listed as such.

*Electricity.* There are three settings. "Today's grid" is the workbench's own delivered-electricity model (CEA v22, 0.889 kg CO₂e/kWh at the plug). "Decarbonising grid" applies the IEA's 3.4% a year decline, extended beyond 2030 as a flagged assumption and averaged over the car's life. "Rooftop solar" uses the IPCC AR5 median for rooftop PV. Petrol, diesel and CNG cars do not change with this setting.

*Real-world use.* Claimed figures (MIDC) are not used directly. The central value is the mean of an independent instrumented test and the owner-reported average where both exist, otherwise the single measurement. Where neither exists, it is the claimed figure divided by the average claimed-to-real ratio of the other electric cars.

*Uncertainty.* There are 10,000 triangular draws (seed 20261216). The draws are shared across cars, so each pair of an electric car and another car gets a probability that the electric car is lower, as well as a break-even distance on the central estimate.

*Recyclability index.* The index is 10 × (mass recovered as material at end of life) ÷ kerb mass. Recovery rates describe Indian practice today, which is mostly informal dismantling. The traction battery uses the BWMR minimum recovery of 90%, and energy recovery does not count. The index is reported per car, per material and per component.

*Data rules.* Every number in `data/reference/vehicles.json` is a recipe that points into the source register (`SRC-*` key, scale, mean of several, or a factor from the core register). Bare numbers are rejected, and literals are allowed only as flagged range bounds. Values from the team's assumptions register are flagged ASSUMPTION and classed Global Proxy unless the recipe says otherwise. Each payload and the page carry the screening statement. The model checks itself every run:

- **CAR-COMPOSITION:** the Swift's material split against ICCT's average Indian hatchback.
- **CAR-GLIDER:** the body takes 50–90% of the mass left once the powertrain is removed.
- **CAR-RECONCILE:** the phases add up to each car's total, and the component network to its lifetime total.

*Interface.* Cars is a ninth section in the Analysis group (shortcut 9). It does not depend on the selected study, and its settings live in the URL (`grid`, `life`, `car`, `vs`, `tab`). It has four tabs:

- **Compare:** phase bars with Monte Carlo whiskers, computed findings, a grid-sensitivity dot plot, cumulative lifetime curves with the break-even point, and an EV-by-other probability grid.
- **Inside a car:** the car as a component network drawn by the supply-chain renderer, with tonnes, "Lifetime total" as the root and a detail panel of materials and recovery, plus a heat map of production emissions by component for every car.
- **End of life:** index rings, recovered and lost mass by material and by component, and the credit.
- **Sources and method:** every input with its provenance, source and derivation.

Colours follow the dataviz method. Four phase colours were validated in both themes (adjacent-pair CVD ΔE 18.8 light and 13.8 dark), and a sequential teal ramp is used for magnitudes and probabilities. Where colour is not needed, identity is carried by line style or marker shape, and every chart has a table view.

*API.* There are four read-only endpoints: `GET /api/v1/vehicles`, `/vehicles/compare`, `/vehicles/{id}` and `/vehicles/{id}/network`. Each has a JSON Schema in `packages/contracts`.

**Consequences.** The pack results are untouched; the cars module consumes them. Every car figure is labelled a screening estimate from public specifications, not a manufacturer or verified result. Its known limits are listed in the methodology:

- Component masses are templates, not teardown data.
- One assembly figure is applied to every maker, which overstates Toyota, who report 100% renewable electricity.
- No battery replacement is assumed.

Adding a car means adding source records and one entry in `vehicles.json`. No code changes, and the tests walk every value back to the register.
