"""India-adapted electricity model (abstract §4.4; features.md P0.7, §9.2).

The CEA factor is CO2-only and generation-side. For electricity delivered to a factory the model:
  (i)   divides by (1 − L) using a sourced T&D loss fraction (CEA denominator convention),
  (ii)  adds CH4/N2O from coal combustion via IPCC 2006 Tier-1 ratios characterised with AR6 GWP100,
  (iii) adds the coal fuel-chain/infrastructure uplift from IPCC AR5 Annex III medians,
and records the edition/FY, units, inclusions and omissions. Upstream excludes stack CH4/N2O, so the
components never double count. A delivered-basis factor cannot be adjusted for losses again.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from .. import reference, units as U
from ..domain.enums import DataStatus, DistributionKind, Gas, ProvenanceClass
from ..domain.models import ExpressionTerm, FactorComponent, Parameter, Pedigree, ScenarioSettings, UncertaintySpec


class ElectricityModelError(ValueError):
    pass


@dataclass
class ElectricityResolution:
    location: str
    factor_id: str
    label: str
    components: list[FactorComponent]
    parameters: dict[str, Parameter]
    explanation: dict = field(default_factory=dict)
    data_status: DataStatus = DataStatus.SOURCED
    unresolved_reason: str | None = None


def _edition(edition_id: str) -> dict:
    for e in reference.electricity()["india"]["cea_editions"]:
        if e["edition_id"] == edition_id:
            return e
    raise ElectricityModelError(f"Unknown CEA edition '{edition_id}'")


def _td_option(option_id: str) -> dict:
    for o in reference.electricity()["india"]["td_loss_options"]:
        if o["option_id"] == option_id:
            return o
    raise ElectricityModelError(f"Unknown T&D option '{option_id}'")


def list_options() -> dict:
    ref = reference.electricity()
    return {
        "cea_editions": ref["india"]["cea_editions"],
        "td_loss_options": ref["india"]["td_loss_options"],
        "historical_series": ref["india"]["historical_series"],
        "non_co2": ref["india"]["non_co2"],
        "upstream": ref["india"]["upstream"],
        "loss_formula": ref["loss_formula"],
    }


def _adders(base_param: str, settings: ScenarioSettings, td_param: str | None, cls_non_co2: ProvenanceClass | None,
            cls_upstream: ProvenanceClass | None) -> list[FactorComponent]:
    ref = reference.electricity()["india"]
    comps: list[FactorComponent] = []
    omd = [td_param] if td_param else []
    if settings.include_non_co2:
        comps.append(FactorComponent(
            component_id="ch4_combustion", label="CH4 from coal combustion (IPCC 2006 ratio)", gas=Gas.CH4_FOSSIL, unit="kgCH4/kWh",
            value=ExpressionTerm(const=1.0, mul=[base_param, "ch4_kg_per_tj"], div=["co2_kg_per_tj_coal"], one_minus_div=omd),
            uncertainty=UncertaintySpec(kind=DistributionKind.FIXED), provenance_class=cls_non_co2,
            source_ids=ref["non_co2"]["source_ids"], characterisation_basis="AR6 GWP100 (CH4 fossil 29.8)"))
        comps.append(FactorComponent(
            component_id="n2o_combustion", label="N2O from coal combustion (IPCC 2006 ratio)", gas=Gas.N2O, unit="kgN2O/kWh",
            value=ExpressionTerm(const=1.0, mul=[base_param, "n2o_kg_per_tj"], div=["co2_kg_per_tj_coal"], one_minus_div=omd),
            uncertainty=UncertaintySpec(kind=DistributionKind.FIXED), provenance_class=cls_non_co2,
            source_ids=ref["non_co2"]["source_ids"], characterisation_basis="AR6 GWP100 (N2O 273)"))
    if settings.include_upstream:
        comps.append(FactorComponent(
            component_id="upstream_fuel_chain", label="Coal fuel chain & infrastructure uplift (IPCC AR5 Annex III)", gas=Gas.CO2E,
            unit="kgCO2e/kWh", value=ExpressionTerm(const=1.0, mul=[base_param, "upstream_uplift"], one_minus_div=omd),
            uncertainty=UncertaintySpec(kind=DistributionKind.FIXED), provenance_class=cls_upstream,
            source_ids=ref["upstream"]["source_ids"], characterisation_basis="AR5 life-cycle medians (flagged basis)"))
    return comps


def resolve_electricity(location: str, settings: ScenarioSettings) -> ElectricityResolution:
    """Return the composite electricity factor for a location under the scenario settings."""
    ep = dict(reference.electricity_parameters())
    ref = reference.electricity()
    if location == "IN":
        if settings.cea_edition == "USER_LOW_CARBON_SITE":
            p = Parameter(param_id="user_low_carbon_factor_IN", label="User-defined low-carbon site supply factor (delivered, life-cycle)",
                          value=float(settings.user_low_carbon_factor or 0.0), unit="kgCO2e/kWh", data_status=DataStatus.ASSUMPTION,
                          source_ids=["SRC-HV-ASSUMPTIONS"], uncertainty=UncertaintySpec(kind=DistributionKind.FIXED),
                          scenario_overridable=False, notes=settings.user_low_carbon_justification)
            comp = FactorComponent(component_id="user_low_carbon", label="User-defined low-carbon supply (assumption)", gas=Gas.CO2E,
                                   unit="kgCO2e/kWh", value=ExpressionTerm(const=1.0, mul=[p.param_id]),
                                   uncertainty=UncertaintySpec(kind=DistributionKind.FIXED), source_ids=["SRC-HV-ASSUMPTIONS"],
                                   characterisation_basis="user-declared life-cycle factor",
                                   notes="Delivered-basis life-cycle value supplied by the user; no T&D or adders applied (would double count).")
            return ElectricityResolution(
                location="IN", factor_id="ELECTRICITY:IN", label="India — user-defined low-carbon site (ASSUMPTION)",
                components=[comp], parameters={p.param_id: p}, data_status=DataStatus.ASSUMPTION,
                explanation={"basis": "delivered, life-cycle (user)", "value_kgco2e_per_kwh": p.value,
                             "justification": settings.user_low_carbon_justification, "td_applied": False,
                             "non_co2": "included in user value (declared)", "upstream": "included in user value (declared)",
                             "label": "USER ASSUMPTION"})
        ed = _edition(settings.cea_edition)
        if not ed.get("selectable"):
            raise ElectricityModelError(ed.get("blocked_reason") or f"Edition {settings.cea_edition} is not selectable")
        td = _td_option(settings.td_loss_option)
        gen_kg_per_kwh = U.convert_compound(float(ed["value"]), ed["unit"], "kgCO2/kWh")
        ped = Pedigree.model_validate(ref["india"]["cea_pedigree"])
        p_gen = Parameter(param_id="grid_ef_gen_IN", label=f"India grid CO2 factor, generation side ({ed['label']})", value=gen_kg_per_kwh,
                          unit="kgCO2/kWh", data_status=DataStatus.SOURCED, source_ids=[ed["source_id"]],
                          uncertainty=UncertaintySpec(kind=DistributionKind.LOGNORMAL_PEDIGREE, basic_variance=0.0006), pedigree=ped,
                          scenario_overridable=False,
                          notes=f"{ed['value']} {ed['unit']} → {gen_kg_per_kwh} kgCO2/kWh (factor of exactly 1).")
        p_td = Parameter(param_id="td_loss_fraction_IN", label=td["label"], value=float(td["value"]), unit="fraction",
                         data_status=DataStatus.SOURCED if td["source_ids"] else DataStatus.ASSUMPTION, source_ids=td["source_ids"],
                         uncertainty=UncertaintySpec.model_validate(td.get("uncertainty") or {"kind": "FIXED"}), scenario_overridable=False,
                         min_value=0.0, max_value=0.5)
        params = {p_gen.param_id: p_gen, p_td.param_id: p_td,
                  "ch4_kg_per_tj": ep["ch4_kg_per_tj"], "n2o_kg_per_tj": ep["n2o_kg_per_tj"],
                  "co2_kg_per_tj_coal": ep["co2_kg_per_tj_coal"], "upstream_uplift": ep["upstream_uplift"]}
        comps = [FactorComponent(
            component_id="co2_delivered", label="CO2, CEA generation-side ÷ (1 − T&D loss)", gas=Gas.CO2, unit="kgCO2/kWh",
            value=ExpressionTerm(const=1.0, mul=["grid_ef_gen_IN"], one_minus_div=["td_loss_fraction_IN"]),
            uncertainty=UncertaintySpec(kind=DistributionKind.FIXED), provenance_class=ProvenanceClass.INDIAN_PRIMARY,
            source_ids=[ed["source_id"], *td["source_ids"]], characterisation_basis="CO2 (GWP 1)")]
        comps += _adders("grid_ef_gen_IN", settings, "td_loss_fraction_IN", ProvenanceClass.INDIAN_ADAPTED, ProvenanceClass.GLOBAL_PROXY)
        flags = []
        if td.get("flag"):
            flags.append(td["flag"])
        if not settings.include_non_co2:
            flags.append("NON_CO2_OMITTED")
        if not settings.include_upstream:
            flags.append("UPSTREAM_OMITTED")
        return ElectricityResolution(
            location="IN", factor_id="ELECTRICITY:IN", label=f"India grid — {ed['label']}; {td['label']}", components=comps, parameters=params,
            explanation={"edition_id": ed["edition_id"], "edition_label": ed["label"], "fy": ed["fy"], "original_value": ed["value"],
                         "original_unit": ed["unit"], "converted_value": gen_kg_per_kwh, "converted_unit": "kgCO2/kWh",
                         "td_option": td["option_id"], "td_loss_fraction": td["value"], "td_formula": ref["loss_formula"],
                         "non_co2": "included (IPCC 2006 ratio, AR6 GWP)" if settings.include_non_co2 else "OMITTED (flagged)",
                         "upstream": "included (AR5 Annex III uplift)" if settings.include_upstream else "OMITTED (flagged)",
                         "basis": "generation-side CO2 corrected to delivered electricity", "flags": flags,
                         "source_ids": [ed["source_id"], *td["source_ids"]]})
    if location == "CN":
        comps = [FactorComponent(component_id="co2_grid", label="CO2, China national average (MEE 2022)", gas=Gas.CO2, unit="kgCO2/kWh",
                                 value=ExpressionTerm(const=1.0, mul=["grid_ef_CN"]), uncertainty=UncertaintySpec(kind=DistributionKind.FIXED),
                                 source_ids=["SRC-MEE-2022-GRID"], characterisation_basis="CO2 (GWP 1)")]
        comps += _adders("grid_ef_CN", settings, None, None, None)
        params = {k: ep[k] for k in ("grid_ef_CN", "ch4_kg_per_tj", "n2o_kg_per_tj", "co2_kg_per_tj_coal", "upstream_uplift")}
        return ElectricityResolution(
            location="CN", factor_id="ELECTRICITY:CN", label="China grid — MEE/NBS 2022 national average (as published)", components=comps,
            parameters=params,
            explanation={"original_value": ep["grid_ef_CN"].value, "original_unit": "kgCO2/kWh", "basis": "as published (consumption-side accounting factor)",
                         "td_applied": False, "non_co2": "included (same IPCC ratio)" if settings.include_non_co2 else "OMITTED",
                         "upstream": "included (same AR5 uplift)" if settings.include_upstream else "OMITTED",
                         "note": "No extra T&D gross-up: MEE factor is published for consumption-side accounting (flagged for verification).",
                         "source_ids": ["SRC-MEE-2022-GRID"]})
    if location == "DE_BENCHMARK":
        comp = FactorComponent(component_id="de_lca", label="Germany electricity, ecoinvent 3.9.1 (benchmark only)", gas=Gas.CO2E,
                               unit="kgCO2e/kWh", value=ExpressionTerm(const=1.0, mul=["grid_ef_DE_benchmark"]),
                               uncertainty=UncertaintySpec(kind=DistributionKind.FIXED), source_ids=["SRC-EES-2025-LFP"],
                               characterisation_basis="ecoinvent 3.9.1 life-cycle (as reported)")
        return ElectricityResolution(location="DE_BENCHMARK", factor_id="ELECTRICITY:DE_BENCHMARK", label="Germany (benchmark reproduction only)",
                                     components=[comp], parameters={"grid_ef_DE_benchmark": ep["grid_ef_DE_benchmark"]},
                                     explanation={"basis": "life-cycle factor as stated by the benchmark", "source_ids": ["SRC-EES-2025-LFP"]})
    raise ElectricityModelError(f"No electricity model for location '{location}'")
