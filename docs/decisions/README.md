# Architecture decision records

Short records of choices that are hard to reverse or surprising without context. Format: context, decision, consequences.

| ADR | Decision |
|---|---|
| [0001](ADR-0001-modular-monolith.md) | Modular monolith: one Python service, domain package with no I/O dependencies |
| [0002](ADR-0002-api-framework.md) | Starlette + Pydantic instead of FastAPI |
| [0003](ADR-0003-sqlite-copy-on-write.md) | SQLite with copy-on-write versions and append-only runs |
| [0004](ADR-0004-calculation-adapter.md) | Native matrix engine behind an adapter; Brightway/openLCA slot |
| [0005](ADR-0005-open-data-sources.md) | Open literature and government data instead of a licensed LCI database |
| [0006](ADR-0006-frontend-toolchain.md) | React + TypeScript bundled with esbuild, local React types, hand-built SVG charts |
| [0007](ADR-0007-provenance-share-method.md) | Component-level, contribution-weighted provenance shares |
| [0008](ADR-0008-electricity-model.md) | Delivered-electricity model for CEA factors |
| [0009](ADR-0009-cell-energy-as-electricity.md) | Cell production energy modelled as electricity |
| [0010](ADR-0010-design-exclusion-coolant.md) | Air-cooled representative pack (coolant excluded by design) |
| [0011](ADR-0011-deterministic-narrative.md) | Template narrative, no language model at run time |
| [0012](ADR-0012-design-language.md) | "Dyed data" design language: provenance as colour + texture + code |
| [0013](ADR-0013-calmer-layout-network-and-wizard.md) | Calmer layout, an animated supply-chain network and a five-step study wizard |
| [0014](ADR-0014-cars-module.md) | A Cars section: screening cradle-to-grave comparison of ten popular cars, by component, with a recyclability index |
| [0015](ADR-0015-adding-cars.md) | Adding a car in the workbench from a checked car card, without changing the curated cars |
| [0016](ADR-0016-indian-data-and-made-in-india.md) | More Indian data (CCTS aluminium, Indian steel and stainless, an India-specific cathode study), a Made-in-India pathway and an emission-factor-origin lens |
