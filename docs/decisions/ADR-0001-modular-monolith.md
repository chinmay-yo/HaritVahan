# ADR-0001: Modular monolith

**Status:** accepted (Phase 0)

**Context.** agents.md §4 asks for clear module boundaries and warns against microservices that only make the architecture look larger. The team is five students with a fixed finale date.

**Decision.** One deployable Python service. `lca_core` holds all domain logic (models, units, provenance, scenarios, engine, uncertainty, validation, inventory import, study patches, reporting) and imports no web, storage or provider code. `services/api` orchestrates and persists. The React workbench lives in `apps/web` and talks only to the versioned API.

**Consequences.** Domain modules are unit-testable without a server; the API can be replaced without touching the science; a later split (for example a separate Monte Carlo worker) is a deployment change, not a rewrite.
