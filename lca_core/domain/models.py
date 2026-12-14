"""Typed domain models (shared contract v1).

These models are the canonical representation used by the engine, the API and exports.
They are strict (unknown fields are rejected) so silent renames cannot slip through.
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .. import units as U
from .enums import (
    CORE_STAGES,
    DataStatus,
    DistributionKind,
    ExclusionType,
    FlowCategory,
    Gas,
    ProductSystemType,
    ProvenanceClass,
    ScopeLevel,
    Stage,
)


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


# --------------------------------------------------------------------------------------
# Sources
# --------------------------------------------------------------------------------------
class SourceValue(_Strict):
    key: str
    value: float
    unit: str
    locator: str


class SourceRecord(_Strict):
    source_id: str
    title: str
    publisher: str
    authors: str | None = None
    year: int | None = None
    source_type: str
    url: str | None = None
    doi: str | None = None
    access_method: str
    licence: str
    redistribution_allowed: bool = False
    allowed_use: str | None = None
    attribution: str | None = None
    publication_date: str | None = None
    observation_period: str | None = None
    retrieved_at: str
    version: str | None = None
    geography: str | None = None
    technology: str | None = None
    units: str | None = None
    values_used: list[SourceValue] = Field(default_factory=list)
    known_gaps: str | None = None
    limitations: str | None = None
    status: Literal["ACTIVE", "PENDING_APPROVAL", "UNAVAILABLE", "SUPERSEDED"] = "ACTIVE"
    reliability_note: str | None = None
    raw_artifact_ref: str | None = None
    checksum: str | None = None


# --------------------------------------------------------------------------------------
# Data quality and uncertainty
# --------------------------------------------------------------------------------------
class Pedigree(_Strict):
    reliability: int = Field(ge=1, le=5)
    completeness: int = Field(ge=1, le=5)
    temporal: int = Field(ge=1, le=5)
    geographical: int = Field(ge=1, le=5)
    technological: int = Field(ge=1, le=5)
    geographical_override_reason: str | None = None
    notes: str | None = None

    def scores(self) -> dict[str, int]:
        return {
            "reliability": self.reliability,
            "completeness": self.completeness,
            "temporal": self.temporal,
            "geographical": self.geographical,
            "technological": self.technological,
        }


class UncertaintySpec(_Strict):
    kind: DistributionKind = DistributionKind.FIXED
    basic_variance: float | None = None      # LOGNORMAL_PEDIGREE: variance of ln (basic uncertainty)
    sigma_ln: float | None = None             # LOGNORMAL: sigma of ln
    sd: float | None = None                   # NORMAL
    low: float | None = None                  # UNIFORM / TRIANGULAR (absolute, same unit as value)
    mode: float | None = None
    high: float | None = None
    justification: str | None = None
    source_ids: list[str] = Field(default_factory=list)
    reason_not_quantified: str | None = None

    @model_validator(mode="after")
    def _check(self) -> "UncertaintySpec":
        k = self.kind
        if k == DistributionKind.LOGNORMAL_PEDIGREE and self.basic_variance is None:
            raise ValueError("LOGNORMAL_PEDIGREE requires basic_variance")
        if k == DistributionKind.LOGNORMAL and (self.sigma_ln is None or self.sigma_ln < 0):
            raise ValueError("LOGNORMAL requires sigma_ln >= 0")
        if k == DistributionKind.NORMAL and (self.sd is None or self.sd < 0):
            raise ValueError("NORMAL requires sd >= 0")
        if k in (DistributionKind.UNIFORM, DistributionKind.TRIANGULAR):
            if self.low is None or self.high is None or not self.low < self.high:
                raise ValueError(f"{k.value} requires low < high")
            if not self.justification:
                raise ValueError(f"{k.value} ranges must carry an explicit justification (never invented)")
        if k == DistributionKind.TRIANGULAR:
            if self.mode is None or not (self.low <= self.mode <= self.high):
                raise ValueError("TRIANGULAR requires low <= mode <= high")
        if k == DistributionKind.NOT_QUANTIFIED and not self.reason_not_quantified:
            raise ValueError("NOT_QUANTIFIED requires reason_not_quantified")
        return self


# --------------------------------------------------------------------------------------
# Parameters and expressions
# --------------------------------------------------------------------------------------
class Parameter(_Strict):
    param_id: str
    label: str
    value: float
    unit: str
    data_status: DataStatus = DataStatus.SOURCED
    source_ids: list[str] = Field(default_factory=list)
    uncertainty: UncertaintySpec = Field(default_factory=UncertaintySpec)
    pedigree: Pedigree | None = None
    scenario_overridable: bool = True
    min_value: float | None = None
    max_value: float | None = None
    notes: str | None = None

    @model_validator(mode="after")
    def _bounds(self) -> "Parameter":
        if self.min_value is not None and self.value < self.min_value:
            raise ValueError(f"{self.param_id}: value {self.value} below minimum {self.min_value}")
        if self.max_value is not None and self.value > self.max_value:
            raise ValueError(f"{self.param_id}: value {self.value} above maximum {self.max_value}")
        return self


class ExpressionTerm(_Strict):
    """value = const × Π mul / Π div / Π (1 − one_minus_div)."""

    const: float = 1.0
    mul: list[str] = Field(default_factory=list)
    div: list[str] = Field(default_factory=list)
    one_minus_div: list[str] = Field(default_factory=list)

    def params(self) -> list[str]:
        return [*self.mul, *self.div, *self.one_minus_div]


class WeightExpr(_Strict):
    param: str | None = None
    complement_of: str | None = None

    @model_validator(mode="after")
    def _one(self) -> "WeightExpr":
        if (self.param is None) == (self.complement_of is None):
            raise ValueError("WeightExpr needs exactly one of 'param' or 'complement_of'")
        return self


class FactorComponent(_Strict):
    component_id: str
    label: str
    gas: Gas
    unit: str
    value: ExpressionTerm
    weight: WeightExpr | None = None
    uncertainty: UncertaintySpec = Field(default_factory=UncertaintySpec)
    provenance_class: ProvenanceClass | None = None
    source_ids: list[str] = Field(default_factory=list)
    characterisation_basis: str = "as reported by source"
    notes: str | None = None

    @field_validator("unit")
    @classmethod
    def _unit(cls, v: str) -> str:
        U.parse_compound(v)
        return v


class EmissionFactor(_Strict):
    factor_id: str
    name: str
    unit: str
    geography: str
    reference_year: int | None = None
    data_status: DataStatus = DataStatus.SOURCED
    components: list[FactorComponent]
    pedigree: Pedigree | None = None
    source_ids: list[str] = Field(default_factory=list)
    provenance_hint: ProvenanceClass | None = None
    material_key: str | None = None
    recycled_content_capable: bool = False
    limitations: str | None = None
    licence_note: str | None = None
    notes: str | None = None

    @field_validator("unit")
    @classmethod
    def _unit(cls, v: str) -> str:
        U.parse_compound(v)
        return v

    @model_validator(mode="after")
    def _components_share_denominator(self) -> "EmissionFactor":
        den = U.parse_compound(self.unit).denominator
        for c in self.components:
            cden = U.parse_compound(c.unit).denominator
            if U.dimension(cden) != U.dimension(den) and not (
                U.dimension(cden) in ("container_transport", "vehicle_distance") and U.dimension(den) == "transport"
            ):
                raise ValueError(f"{self.factor_id}/{c.component_id}: denominator '{cden}' incompatible with '{den}'")
        return self


# --------------------------------------------------------------------------------------
# Inventory
# --------------------------------------------------------------------------------------
class QuantitySpec(_Strict):
    mode: Literal["LITERAL", "PARAM", "TRANSPORT", "UNRESOLVED"] = "LITERAL"
    original_value: float | None = None
    original_unit: str | None = None
    conversion_method: str | None = None
    conversion_factor: float | None = None   # canonical_value == original_value × conversion_factor (tested)
    canonical_value: float | None = None
    canonical_unit: str
    param: str | None = None
    multiplier: float = 1.0
    mass_param: str | None = None
    distance_param: str | None = None
    uncertainty: UncertaintySpec = Field(default_factory=UncertaintySpec)

    @model_validator(mode="after")
    def _mode(self) -> "QuantitySpec":
        U.unit(self.canonical_unit)
        if self.mode == "LITERAL":
            if self.canonical_value is None:
                raise ValueError("LITERAL quantity requires canonical_value")
            if self.original_value is None or self.original_unit is None:
                raise ValueError("LITERAL quantity must retain original_value and original_unit")
        elif self.mode == "PARAM":
            if not self.param:
                raise ValueError("PARAM quantity requires 'param'")
        elif self.mode == "TRANSPORT":
            if not (self.mass_param and self.distance_param):
                raise ValueError("TRANSPORT quantity requires mass_param and distance_param")
            if U.dimension(self.canonical_unit) != "transport":
                raise ValueError("TRANSPORT quantity must use a transport unit (tkm)")
        return self


class Adaptation(_Strict):
    method: str
    parameters: dict[str, Any] = Field(default_factory=dict)
    equation: str | None = None
    references: list[str] = Field(default_factory=list)
    original_value_note: str | None = None


class GlobalProxyNote(_Strict):
    reason: str
    future_data_target: str


class Exclusion(_Strict):
    type: ExclusionType
    reason: str
    evidence_source_ids: list[str] = Field(default_factory=list)
    screening_note: str | None = None


class Exchange(_Strict):
    exchange_id: str
    process_id: str
    process_name: str
    stage: Stage
    flow_name: str
    flow_category: FlowCategory
    scope_level: ScopeLevel
    component_group: str
    material_key: str | None = None
    quantity: QuantitySpec
    factor_id: str | None = None
    geography: str
    data_geography: str | None = None
    reference_year: int | None = None
    source_ids: list[str] = Field(default_factory=list)
    source_version: str | None = None
    retrieved_at: str | None = None
    provenance_class: ProvenanceClass | None = None
    adaptation: Adaptation | None = None
    global_proxy: GlobalProxyNote | None = None
    pedigree: Pedigree | None = None
    data_status: DataStatus = DataStatus.SOURCED
    licence_note: str | None = None
    limitations: str | None = None
    excluded: bool = False
    exclusion: Exclusion | None = None
    aggregates_stages: list[Stage] = Field(default_factory=list)
    active_when: dict[str, str] | None = None
    notes: str | None = None

    @model_validator(mode="after")
    def _consistency(self) -> "Exchange":
        if self.excluded and self.exclusion is None:
            raise ValueError(f"{self.exchange_id}: excluded exchanges need an exclusion reason")
        if self.data_status == DataStatus.UNRESOLVED and self.quantity.mode != "UNRESOLVED" and self.factor_id:
            # allowed: quantity known but factor missing → handled by factor_id None
            pass
        return self

    def in_core_boundary(self) -> bool:
        return self.stage in CORE_STAGES


class FunctionalUnit(_Strict):
    description: str
    quantity: float = 1.0
    unit: str
    basis: str
    per_kg_reporting: bool = False


class Boundary(_Strict):
    type: Literal["CRADLE_TO_GATE"] = "CRADLE_TO_GATE"
    included_stages: list[Stage]
    excluded_stages: list[Stage]
    gate_description: str
    eol_extension_available: bool = True
    cut_off_rule: str = "Exclude flows below ~1% of mass AND of GHG where evidence supports; every exclusion logged."

    @model_validator(mode="after")
    def _no_overlap(self) -> "Boundary":
        if set(self.included_stages) & set(self.excluded_stages):
            raise ValueError("A stage cannot be both included and excluded")
        return self


class DeclaredMasses(_Strict):
    cell_mass_kg_per_fu: float | None = None
    pack_mass_kg_per_fu: float | None = None
    product_mass_kg: float | None = None
    mass_balance_tolerance_pct: float = 2.0
    derivation: str | None = None


class ProductSystem(_Strict):
    product_system_id: str
    type: ProductSystemType
    name: str
    chemistry: str | None = None
    application: str
    functional_unit: FunctionalUnit
    reference_flow: str
    boundary: Boundary
    declared_masses: DeclaredMasses = Field(default_factory=DeclaredMasses)
    parameters: list[Parameter] = Field(default_factory=list)
    exchanges: list[Exchange] = Field(default_factory=list)
    factory_location: str
    cell_format: str | None = None
    representative_system_notes: list[str] = Field(default_factory=list)
    synthetic: bool = False
    notes: str | None = None

    @model_validator(mode="after")
    def _unique_ids(self) -> "ProductSystem":
        seen: set[str] = set()
        for e in self.exchanges:
            if e.exchange_id in seen:
                raise ValueError(f"Duplicate exchange_id '{e.exchange_id}'")
            seen.add(e.exchange_id)
        pseen: set[str] = set()
        for p in self.parameters:
            if p.param_id in pseen:
                raise ValueError(f"Duplicate parameter '{p.param_id}'")
            pseen.add(p.param_id)
        return self


# --------------------------------------------------------------------------------------
# Scenarios
# --------------------------------------------------------------------------------------
class ScenarioSettings(_Strict):
    cell_origin: Literal["IMPORTED_CHINA", "DOMESTIC_INDIA"] = "IMPORTED_CHINA"
    # Made-in-India pathway (ADR-0016): cell materials with an Indian producer use Indian data. Needs domestic cells.
    material_sourcing: Literal["IMPORTED", "INDIA_LOCALISED"] = "IMPORTED"
    cea_edition: str = "CEA_V22_FY2025_26"
    td_loss_option: str = "ALL_INDIA_TD_2022_23"
    include_non_co2: bool = True
    include_upstream: bool = True
    user_low_carbon_factor: float | None = None          # kgCO2e/kWh delivered, user assumption
    user_low_carbon_justification: str | None = None
    domestic_leg_mode: Literal["ROAD", "RAIL"] = "ROAD"
    eol_enabled: bool = False
    eol_recovery_option: str = "BWMR_2026_27_90"
    electricity_location_override: str | None = None     # used by benchmark reproduction (e.g. DE_BENCHMARK)
    scope_level_filter: ScopeLevel | None = None         # used by benchmark reproduction (e.g. CELL)

    @model_validator(mode="after")
    def _localised_needs_domestic_cells(self) -> "ScenarioSettings":
        if self.material_sourcing == "INDIA_LOCALISED" and self.cell_origin != "DOMESTIC_INDIA":
            raise ValueError("India-localised cell materials need cells made in India (cell_origin = DOMESTIC_INDIA): "
                             "imported cells arrive with their own foreign-made materials")
        return self

    @model_validator(mode="after")
    def _low_carbon(self) -> "ScenarioSettings":
        if self.cea_edition == "USER_LOW_CARBON_SITE":
            if self.user_low_carbon_factor is None or self.user_low_carbon_factor < 0:
                raise ValueError("User-defined low-carbon site requires a non-negative factor (kgCO2e/kWh delivered)")
            if not self.user_low_carbon_justification or len(self.user_low_carbon_justification.strip()) < 10:
                raise ValueError("User-defined low-carbon site requires a written justification (assumption)")
        return self


class Scenario(_Strict):
    scenario_id: str
    name: str
    description: str = ""
    kind: Literal["BASELINE", "ALTERNATIVE", "SENSITIVITY"] = "ALTERNATIVE"
    settings: ScenarioSettings = Field(default_factory=ScenarioSettings)
    parameter_overrides: dict[str, float] = Field(default_factory=dict)
    assumption_owner: str = "Team HaritVahan"
    confidence: Literal["HIGH", "MEDIUM", "LOW"] = "MEDIUM"
    source_ids: list[str] = Field(default_factory=list)
    template_id: str | None = None
    notes: str | None = None
