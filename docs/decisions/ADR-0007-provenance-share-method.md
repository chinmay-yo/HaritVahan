# ADR-0007: Component-level, contribution-weighted provenance shares

**Status:** accepted

**Context.** P0.5 requires provenance shares weighted by a documented method, not row counts. An Indian Adapted electricity exchange contains a Global Proxy upstream uplift; labelling the whole contribution "adapted" would overstate India-specificity.

**Decision.** Share(class) = Σ positive characterised contributions attributed to the class ÷ Σ positive contributions in the core boundary. Attribution happens per factor component; a component's effective class is the least India-specific of the exchange class and the component class. Credits are excluded from the denominator.

**Consequences.** The LFP baseline shows 0.2% Indian Adapted and 99.8% Global Proxy, an honest reading that the dashboard states in plain words. Shares reconcile by construction and are regression-tested.
