# ADR-0002: Starlette + Pydantic instead of FastAPI

**Status:** accepted

**Context.** agents.md §4.4 suggests FastAPI. The build environment is offline and FastAPI was not available, while Starlette (FastAPI's own foundation), Pydantic 2 and uvicorn were.

**Decision.** Use Starlette routes with explicit Pydantic request models (`services/api/schemas.py`) and a hand-assembled OpenAPI 3.1 document that references the JSON Schemas in `packages/contracts`. Errors use one envelope: `{"error": {"code", "message", "details"}}`.

**Consequences.** Same validation and performance characteristics as FastAPI with a slightly more explicit route registry. Moving to FastAPI later is mechanical because request models and handlers are already separate.
