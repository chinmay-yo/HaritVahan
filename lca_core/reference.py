"""Loaders for versioned reference data (source register, factors, electricity model, benchmarks).

Reference files live in data/reference/ and are validated against the domain models on load.
The data directory can be relocated with the HV_DATA_DIR environment variable.
"""
from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

from .domain.models import EmissionFactor, Parameter, ProductSystem, SourceRecord


def data_dir() -> Path:
    env = os.environ.get("HV_DATA_DIR")
    if env:
        return Path(env)
    return Path(__file__).resolve().parents[1] / "data"


def _load(rel: str) -> Any:
    return json.loads((data_dir() / rel).read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def sources() -> dict[str, SourceRecord]:
    raw = _load("reference/sources.json")
    return {s["source_id"]: SourceRecord.model_validate(s) for s in raw["sources"]}


@lru_cache(maxsize=1)
def source_register_meta() -> dict:
    raw = _load("reference/sources.json")
    return {k: v for k, v in raw.items() if k != "sources"}


@lru_cache(maxsize=1)
def factors() -> dict[str, EmissionFactor]:
    raw = _load("reference/factors.json")
    return {f["factor_id"]: EmissionFactor.model_validate(f) for f in raw["factors"]}


@lru_cache(maxsize=1)
def factor_library_version() -> str:
    return _load("reference/factors.json")["library_version"]


@lru_cache(maxsize=1)
def electricity() -> dict:
    return _load("reference/electricity.json")


@lru_cache(maxsize=1)
def electricity_parameters() -> dict[str, Parameter]:
    return {p["param_id"]: Parameter.model_validate(p) for p in electricity()["parameters"]}


@lru_cache(maxsize=1)
def gwp() -> dict:
    return _load("reference/gwp_ar6.json")


@lru_cache(maxsize=1)
def benchmarks() -> list[dict]:
    return _load("reference/benchmarks.json")["benchmarks"]


@lru_cache(maxsize=1)
def scenario_templates() -> list[dict]:
    return _load("reference/scenario_templates.json")["templates"]


@lru_cache(maxsize=1)
def eol() -> dict:
    return _load("reference/eol.json")


@lru_cache(maxsize=1)
def vehicles() -> dict:
    """Cars module inputs: recipes that point into the source register (never copies of its numbers)."""
    return _load("reference/vehicles.json")


CASE_STUDY_FILES = {
    "PS-LFP-E2W3W-PACK": "reference/case_studies/lfp_e2w3w_pack.json",
    "PS-NMC811-E2W3W-PACK": "reference/case_studies/nmc811_e2w3w_pack.json",
    "PS-E2W-POWERTRAIN-SYNTH": "samples/powertrain_e2w_synthetic.json",
}


def case_study(product_system_id: str) -> ProductSystem:
    return ProductSystem.model_validate(_load(CASE_STUDY_FILES[product_system_id]))


def case_study_raw(product_system_id: str) -> dict:
    return _load(CASE_STUDY_FILES[product_system_id])


def clear_caches() -> None:
    for fn in (sources, source_register_meta, factors, factor_library_version, electricity, electricity_parameters,
               gwp, benchmarks, scenario_templates, eol, vehicles):
        fn.cache_clear()
