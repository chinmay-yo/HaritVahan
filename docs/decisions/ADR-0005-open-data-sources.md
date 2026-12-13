# ADR-0005: Open data instead of a licensed LCI database

**Status:** accepted

**Context.** The ecoinvent educational licence needs approval that can take days; the brief judges transparency and defensibility rather than premium data (abstract §5).

**Decision.** Build the reference library from government statistics (CEA, RBI, Ministry of Power), IPCC guidelines, and peer-reviewed or technical sources with published values (EES 2025, Degen 2023, Kallitsis 2024, Peiseler 2024, GREET-based studies, IAI, ICA, worldsteel, GLEC, India GHG Platform, BWMR 2022). Every value is recorded with a locator in `data/reference/sources.json`; licences are recorded and restricted sources are cited, never redistributed.

**Consequences.** Most material factors are Global Proxies, which the provenance mix shows plainly. Replacing a proxy with Indian data is a register entry plus a factor change, with no code change.
