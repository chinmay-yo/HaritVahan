# ADR-0009: Cell production energy modelled as electricity

**Status:** accepted

**Context.** Degen et al. (2023) report total cell-production energy (electricity plus natural gas) per kWh of cell capacity. The split by carrier is not given for the factory archetype used.

**Decision.** Model the full 37.5 kWh/kWh (triangular 30–37.5–55) as grid electricity of the cell-manufacturing location. The exchange records this limitation and the benchmark reproduction reports it as the driver of the gap.

**Consequences.** Conservative (high) cell-production emissions on coal-heavy grids, which places the LFP cell-level subtotal above literature corridors; the validation reports this as explained, not adjusted. A carrier split from plant data would replace it.
