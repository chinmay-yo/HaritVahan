# ADR-0003: SQLite with copy-on-write versions

**Status:** accepted

**Context.** P0.1 requires immutable result snapshots and versioned studies; features.md §11 requires that failed imports never corrupt saved results. PostgreSQL is suggested for multi-user deployments but adds operational weight for a demo that must also run serverless.

**Decision.** SQLite in WAL mode. A study version is one JSON payload plus a SHA-256 content hash. Every edit is a list of patch operations applied to the current version, producing a new version; a stale base version returns `409 Conflict`. Database triggers reject `UPDATE` and `DELETE` on `study_versions`, `runs` and `raw_artifacts`, and the audit log is append-only. Deterministic runs are keyed by input hash, so identical inputs return the same snapshot.

**Consequences.** Reproducibility and auditability are enforced by the database, not by convention. A single writer is enough for the prototype; migrating to PostgreSQL keeps the same tables and triggers.
