# ADR-0016: More Indian data, a Made-in-India pathway and a second provenance lens

**Status:** accepted. Extends ADR-0005 (open data) and ADR-0007 (provenance shares). ADR-0007's share method is unchanged.

**Context.** Version 1.2.0 put 99.8% of the baseline pack result on Global Proxy data. That is honest: in the baseline the cells are made in China, so the cell materials and the cell-plant electricity are Chinese and cannot be relabelled as Indian. But it hid the Indian data the workbench could use. Three gaps stood out:

- Pack steel and stainless parts are bought from Indian suppliers (the domestic freight leg X26 already says so), yet they used global factors.
- Official Indian data existed for the materials an Indian supply chain would make first, and none of it was in the register: the Carbon Credit Trading Scheme's notified intensities for every Indian aluminium smelter and refinery, an Indian stainless producer's assured inventory, and an India-specific LCA of LFP cathode material.
- There was no scenario for a supply chain that moves to India beyond the cell plant, though that is the aim of the PLI-ACC scheme.

**Decision.**

*Indian sources (register 1.1.0 → 1.2.0: 80 records, 407 values).*

| Source | What it gives | Used for |
|---|---|---|
| GHG Emission Intensity Target Rules 2025, Schedule Table 1 (MoEFCC, G.S.R. 739(E)) | Baseline 2023-24 output and tCO2e/t for all 8 primary smelters and 5 alumina refineries | `EF-AL-IN` |
| NALCO Environmental Statement 2023-24 (Form V) | 1,947.4 kg alumina per t aluminium | links refinery and smelter intensities |
| Ministry of Steel, Rajya Sabha reply (already in the register) | 2.54 tCO2 per t crude steel, FY 2023-24 | `EF-STEEL-IN` |
| Jindal Stainless ESG factsheet FY 2024-25 | Scope 1, Scope 2, upstream Scope 3 and intensities | `EF-STAINLESS-IN` |
| Verma et al. (2026), *Minerals* 16(3):247 | LFP cathode material made in India on the Indian grid: 27.6 kgCO2e per kWh of pack, with its precursor inputs | `EF-LFP-CAM-IN` |
| IUPAC standard atomic weights 2021 | Atomic weights | stoichiometric cathode mass |
| IISD (2024), localising battery supply chains in India | Indian producers and planned capacities | scope of the Made-in-India pathway |
| Assumption A8 | 1,500 km (600–2,000) from Indian material suppliers to the cell plant | new freight leg |

*Indian factors.* Each is built only from register values, with the arithmetic in its notes:

- `EF-AL-IN` = production-weighted smelter intensity (16.20) + production-weighted refinery intensity (0.985 t/t alumina) × 1.9474 t alumina per t metal = 18.12 kgCO2e/kg. The CCTS boundary is gate to gate, so the factor is a lower bound for cradle-to-gate metal. Supplier-unknown ranges come from the plant spread (13.89–20.55 for smelting).
- `EF-STEEL-IN` = 2.54 kgCO2/kg, the national average across routes (CO2 only, crude steel basis).
- `EF-STAINLESS-IN` = Scope 1 + Scope 2 + upstream Scope 3 per tonne = 2.33 kgCO2e/kg. The uncertainty runs from Scope 1 + 2 alone (1.85) to the global average (7.0), because Scope 3 categories are not itemised and the producer's scrap-heavy mix may understate 300-series parts.
- `EF-LFP-CAM-IN` = 27.6 ÷ 1.999 kg cathode per kWh of pack (iron-limited stoichiometry) = 13.81 kgCO2e/kg. It is Indian Adapted: a GREET inventory adapted to India by the study's authors. It is static and does not follow the scenario's CEA edition.

The recycled-content components inside the Indian factors stay Global Proxy, because there are no Indian secondary-route values yet.

*Indian Adapted pack parts in every scenario.* X15/N15 (pack steel) and X16/N16 (stainless parts) now use the Indian factors. Their quantities still come from the BatPaC/GREET automotive pack proportions, so they are Indian Adapted with a recorded adaptation, not Indian Primary.

*Made-in-India pathway.* A new scenario setting, `material_sourcing`, takes `IMPORTED` (default) or `INDIA_LOCALISED`. `INDIA_LOCALISED` is only valid with `cell_origin = DOMESTIC_INDIA`, because imported cells arrive with their own foreign-made materials. The rule is enforced in the model and in the scenario editor.

In the LFP case study, three India-made alternatives replace their imported counterparts:

- X27 cathode material replaces X06;
- X28 aluminium foil replaces X09;
- X29 aluminium can replaces X12.

The quantities are identical: the cell design does not change, only where the material is made. Three freight legs carry the new split:

- X30, sea, for the still-imported materials;
- X31, road from the port, for those materials;
- X32, road from Indian suppliers, under assumption A8.

These replace X23 and X24. Graphite, copper foil, electrolyte, separator and binders stay imported, because no Indian product footprints exist yet. The NMC811 variant has no India-made alternatives yet; selecting the pathway there raises a `NO_LOCALISED_ALTERNATIVES` warning and changes only the cell plant. The template `TPL-MADE-IN-INDIA` is seeded in the LFP study, with its own Monte Carlo run.

*Mass balance.* The mass-balance check now counts only exchanges active in the scenario, so alternatives are never double counted.

*A second lens: emission-factor origin.* Results now also carry `contributions.by_factor_origin` and `factor_origin_method`. These are the same positive contributions grouped by the class of the emission-factor component alone: its own class, otherwise its factor's provenance hint, otherwise Global Proxy. A user-defined low-carbon site factor counts as Global Proxy in this lens, because it is an assumption rather than an Indian dataset.

The lens answers how much of the footprint is computed with Indian emission data. It is shown beside the ADR-0007 inventory shares and never replaces them. The inventory classes still need Indian evidence for both the quantity and the factor, so they remain the headline.

**Consequences.**

| LFP scenario | Total (kgCO2e/kWh) | Inventory: IA / GP | Emission factors: IP / IA / GP |
|---|---:|---|---|
| Baseline, imported cells | 88.45 (was 90.11) | 4.3% / 95.7% | 4.3% / 0% / 95.7% |
| Domestic cells | 100.02 (was 101.67) | 34.7% / 65.3% | 34.6% / 0.1% / 65.3% |
| Made in India | 115.92 | 68.0% / 32.0% | 45.4% / 22.7% / 32.0% |

- **The baseline is lower.** The Indian stainless producer's footprint is lower than the global average, and Indian steel is slightly higher.
- **The Indian Primary share of the inventory stays 0%.** No exchange yet has an Indian quantity as well as an Indian factor. The first data targets are an Indian pack teardown bill of materials and metered cell-plant energy.
- **Making more of the chain in India raises the footprint on today's supply** (+31% against imported cells). India's grid and its coal-powered smelters are carbon-intensive, so localisation needs clean power to pay off. The workbench now shows this with official Indian data instead of an assumption.
- **The car comparison moves slightly.** Its battery factor comes from the LFP and NMC baselines: a few cars change by 1 g/km, and the Windsor's battery node falls from 3.42 to 3.36 t.
- **Regression fixtures were regenerated deliberately.** The golden fixture now also pins the factor-origin shares.
