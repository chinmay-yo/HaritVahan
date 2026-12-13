# ADR-0004: Native matrix engine behind an adapter

**Status:** accepted

**Context.** The abstract planned Brightway/openLCA with ecoinvent. features.md P0.9 allows "a transparent calculation path for the prototype if a full engine integration is unavailable, but label the implementation and method accurately". Neither Brightway nor a licensed database was available in time.

**Decision.** `lca_core/calculation/adapters.py` defines `LcaCalculationAdapter`. `NativeMatrixAdapter` implements GHG = Σ A × EF over the resolved inventory with component-level characterisation and reconciliation to 1e-9. Results carry `engine: {name: "haritvahan-native-engine", version: "1.0.0", adapter: "native-matrix"}`. `BrightwayAdapter` exists as a slot and raises `AdapterUnavailable` with a pointer to this record.

**Consequences.** The method is transparent and fast (a 1,000-exchange inventory calculates well under the 5 s budget). Background-system depth comes from aggregated cradle-to-gate factors instead of a linked technosphere matrix; this is stated in the methodology. A Brightway adapter can be added without changing the UI or API.
