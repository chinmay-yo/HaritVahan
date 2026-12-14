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


class CardSource(BaseModel):
    """One document the car's figures come from: a new one, or an existing register source by id."""
    model_config = ConfigDict(extra="forbid")
    ref: str = Field(description="Short label the figures cite, for example S1")
    existing: str | None = Field(default=None, description="Id of a source already in the register")
    title: str | None = None
    publisher: str | None = None
    year: int | None = None
    url: str | None = None
    kind: Literal["manufacturer", "road_test", "listing", "overseas"] | None = None


class CardFigure(BaseModel):
    """A figure as the source gives it, with the source label and where in the source it appears."""
    model_config = ConfigDict(extra="forbid")
    value: float | str | None = None
    unit: str | None = None
    source: str | None = None
    where: str | None = None
    low: float | None = None
    high: float | None = None
    cycle: str | None = None
    label: str | None = None


class VehicleCardRequest(BaseModel):
    """A car card (ADR-0015): the car, its sources and its figures. Checked in plain words by POST /vehicles/check."""
    model_config = ConfigDict(extra="allow")
    card_version: int = 1
    powertrain: Literal["BEV", "HEV", "PETROL", "DIESEL", "CNG"]
    brand: str
    model: str
    variant: str = ""
    maker: str = ""
    segment: str = ""
    chemistry: str | None = None
    drivetrain: Literal["standard", "suv"] | None = None
    tyre_size: str
    sources: list[CardSource]
    figures: dict[str, CardFigure]
    real_world: list[CardFigure] = Field(default_factory=list)
    selection: CardFigure | None = None
