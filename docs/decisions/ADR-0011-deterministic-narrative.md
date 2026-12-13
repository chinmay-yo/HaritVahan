# ADR-0011: Template narrative, no language model at run time

**Status:** accepted

**Context.** agents.md allows AI summaries only later and only with citations; the deterministic engine must stay authoritative.

**Decision.** `lca_core/reporting/narrative.py` assembles the result summary from templates filled with values from the saved run, and attaches the source IDs behind each paragraph plus a bibliography.

**Consequences.** Summaries are reproducible, cite their evidence and cannot invent factors. A citation-grounded AI feature remains P1 work behind the same data.
