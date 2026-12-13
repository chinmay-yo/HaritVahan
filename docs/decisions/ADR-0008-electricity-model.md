# ADR-0008: Delivered-electricity model for CEA factors

**Status:** accepted

**Context.** CEA factors are generation-side and CO₂-only. P0.7 requires a sourced T&D adjustment and CH₄/N₂O/upstream additions with double-counting protection, and forbids shipping the abstract's approximate conservative value as official.

**Decision.** EF = CO₂<sub>gen</sub>/(1 − L) + CH₄ and N₂O from IPCC 2006 coal ratios (AR6 GWPs) + upstream uplift 7.89% (AR5 Annex III) applied to direct CO₂ only. Editions v22/v21/v20 are selectable; the conservative edition is listed but blocked; a user low-carbon site factor requires a justification and is labelled a user assumption. Each part is a separate factor component with its own provenance class and source.

**Consequences.** The UI and exports show edition, FY, original and converted units, the loss assumption and gas treatment. Direction-of-change and unit-conversion tests guard the model.
