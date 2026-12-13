"""Request schemas (validated at the API boundary)."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class _Req(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CreateStudyRequest(_Req):
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(default="", max_length=2000)
    base_product_system_id: Literal["PS-LFP-E2W3W-PACK", "PS-NMC811-E2W3W-PACK", "PS-E2W-POWERTRAIN-SYNTH"] = "PS-LFP-E2W3W-PACK"
    template_ids: list[str] | None = None
    geography: str = "IN"
    reference_year: int = Field(default=2026, ge=2000, le=2100)


class UpdateStudyRequest(_Req):
    title: str | None = Field(default=None, min_length=3, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    status: Literal["DRAFT", "IN_REVIEW", "FINAL"] | None = None


class DuplicateRequest(_Req):
    title: str | None = Field(default=None, min_length=3, max_length=160)


class NewVersionRequest(_Req):
    base_version_id: str
    ops: list[dict[str, Any]] = Field(min_length=1, max_length=500)
    note: str = Field(default="", max_length=500)


class CalculateRequest(_Req):
    scenario_id: str | None = None
    version_id: str | None = None


class MonteCarloRequest(_Req):
    scenario_id: str | None = None
    version_id: str | None = None
    runs: int = Field(default=10_000, ge=100, le=200_000)
    seed: int = Field(default=20261216, ge=0, le=2**63 - 1)


class CompareRequest(_Req):
    scenario_a: str
    scenario_b: str
    version_id: str | None = None


class CompareRunsRequest(_Req):
    run_a: str
    run_b: str


class SpreadRequest(_Req):
    scenario_ids: list[str] | None = None
    version_id: str | None = None


class ReproduceRequest(_Req):
    scenario_id: str | None = None
    version_id: str | None = None


class AnnotationRequest(_Req):
    body: str = Field(min_length=1, max_length=4000)
    author: str = Field(default="reviewer", max_length=80)
    target_type: Literal["study", "exchange", "scenario", "result", "source"] = "study"
    target_id: str | None = None
    version_id: str | None = None


class AnnotationStatusRequest(_Req):
    status: Literal["OPEN", "RESOLVED"]
    actor: str = Field(default="reviewer", max_length=80)


class SaveTemplateRequest(_Req):
    scenario_id: str
    name: str | None = Field(default=None, max_length=120)


REQUEST_MODELS = [CreateStudyRequest, UpdateStudyRequest, DuplicateRequest, NewVersionRequest, CalculateRequest, MonteCarloRequest,
                  CompareRequest, CompareRunsRequest, SpreadRequest, ReproduceRequest, AnnotationRequest, AnnotationStatusRequest,
                  SaveTemplateRequest]
