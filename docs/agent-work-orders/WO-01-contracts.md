# Work Order: Domain contracts v1 and JSON Schemas

## Goal
Freeze the canonical exchange, product system, scenario, source and result contracts so every module builds against the same shapes.

## Context
agents.md §4–6; features.md §6; ADR-0001, ADR-0003.

## Owned module
`lca_core/domain/`, `packages/contracts/`, `scripts/gen_contracts.py`.

## Inputs and contracts
Pydantic 2.13.5 strict models; contract version 1.0.0 in `packages/contracts/VERSION`.

## Required behaviour
1. Every model rejects unknown fields.
2. Quantities keep original value/unit beside canonical value/unit and the conversion method.
3. Provenance class is mandatory or the exchange is UNRESOLVED with a reason.
4. JSON Schemas and example payloads are generated, not hand-edited.

## Non-goals
UI and API code.

## Acceptance criteria
- `tests/unit/test_models.py` passes.
- `tests/contract/test_api_contracts.py` validates live responses against the schemas.

## Commands to run
```bash
python3 scripts/gen_contracts.py && HV_NO_AUTOAPP=1 python3 -m pytest -q tests/unit/test_models.py tests/contract
```

## Handover
Done. Models in `lca_core/domain/models.py`; 16 schemas and examples in `packages/contracts`. Additive changes only from here; bump the version for breaking changes.
