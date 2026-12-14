"""Scenario resolver: product system + scenario → fully resolved, calculation-ready inventory.

The resolver never mutates the baseline study. It merges scenario overrides over product-system
parameters, activates/deactivates scenario-conditional exchanges, binds electricity factors,
and records every changed value so that scenario deltas can be explained.
"""
from __future__ import annotations

import copy
from dataclasses import dataclass, field
from typing import Any

from .. import reference, units as U
from ..domain.enums import DataStatus, DistributionKind, Gas, ProvenanceClass, ScopeLevel
from ..domain.models import (
    EmissionFactor,
    Exchange,
    FactorComponent,
    Parameter,
    ProductSystem,
    Scenario,
    ScenarioSettings,
    UncertaintySpec,
)
from ..provenance.rules import combine_classes
from .electricity import ElectricityModelError, resolve_electricity


class ScenarioError(ValueError):
    pass


@dataclass
class ResolvedParam:
    param_id: str
    label: str
    value: float
    unit: str
    data_status: str
    source_ids: list[str]
    uncertainty: UncertaintySpec
    pedigree: Any
    origin: str
    baseline_value: float | None = None
    notes: str | None = None

    @property
    def overridden(self) -> bool:
        return self.baseline_value is not None and self.baseline_value != self.value


@dataclass
class ResolvedComponent:
    component_id: str
    label: str
    gas: str
    unit: str
    const: float
    mul: list[str]
    div: list[str]
    one_minus_div: list[str]
    weight_param: str | None
    weight_complement: bool
    uncertainty: UncertaintySpec
    provenance_class: str
    source_ids: list[str]
    characterisation_basis: str
    gwp: float
    notes: str | None = None
    factor_pedigree: Any = None
    # Origin of the emission factor alone (ADR-0016), before it is combined with the exchange's quantity class.
    factor_origin: str = "GLOBAL_PROXY"


@dataclass
class ResolvedFactor:
    factor_id: str
    name: str
    unit: str
    components: list[ResolvedComponent]
    data_status: str
    source_ids: list[str]
    pedigree: Any
    limitations: str | None
    explanation: dict = field(default_factory=dict)


@dataclass
class ResolvedExchange:
    exchange: Exchange
    status: str  # INCLUDED | EXCLUDED | UNRESOLVED | INACTIVE
    reason: str | None
    quantity_value: float | None
    quantity_unit: str
    factor: ResolvedFactor | None
    provenance_class: str | None

    @property
    def exchange_id(self) -> str:
        return self.exchange.exchange_id


@dataclass
class ResolvedInventory:
    product_system: ProductSystem
    scenario: Scenario
    settings: ScenarioSettings
    params: dict[str, ResolvedParam]
    exchanges: list[ResolvedExchange]
    electricity: dict[str, dict]
    warnings: list[dict]

    def included(self) -> list[ResolvedExchange]:
        return [e for e in self.exchanges if e.status == "INCLUDED"]

    def by_id(self, exchange_id: str) -> ResolvedExchange:
        for e in self.exchanges:
            if e.exchange_id == exchange_id:
                return e
        raise KeyError(exchange_id)


def _gwp(gas: str) -> float:
    return float(reference.gwp()["factors"][gas])


def scenario_from_template(template_id: str, scenario_id: str | None = None) -> Scenario:
    for t in reference.scenario_templates():
        if t["template_id"] == template_id:
            return Scenario(
                scenario_id=scenario_id or template_id.replace("TPL-", "SC-"),
                name=t["name"], description=t.get("description", ""), kind=t.get("kind", "ALTERNATIVE"),
                settings=ScenarioSettings.model_validate(t.get("settings", {})),
                parameter_overrides=dict(t.get("parameter_overrides", {})), confidence=t.get("confidence", "MEDIUM"),
                source_ids=t.get("source_ids", []), template_id=template_id,
            )
    raise ScenarioError(f"Unknown scenario template '{template_id}'")


def _eval_expr_scalar(const: float, mul: list[str], div: list[str], omd: list[str], params: dict[str, ResolvedParam]) -> float:
    v = const
    for p in mul:
        v *= params[p].value
    for p in div:
        d = params[p].value
        if d == 0:
            raise ScenarioError(f"Parameter '{p}' is zero in a divisor")
        v /= d
    for p in omd:
        d = 1.0 - params[p].value
        if d <= 0:
            raise ScenarioError(f"Parameter '{p}' gives a non-positive (1 − x) divisor")
        v /= d
    return v


def component_ef(c: ResolvedComponent, params: dict[str, ResolvedParam]) -> float:
    """Characterised emission factor of one component (kgCO2e per unit of quantity)."""
    v = _eval_expr_scalar(c.const, c.mul, c.div, c.one_minus_div, params)
    if c.weight_param:
        w = params[c.weight_param].value
        v *= (1.0 - w) if c.weight_complement else w
    return v * c.gwp


def component_gas_amount(c: ResolvedComponent, params: dict[str, ResolvedParam]) -> float:
    """Uncharacterised gas mass per unit of quantity (kg gas per unit)."""
    return component_ef(c, params) / c.gwp if c.gwp else 0.0


def _resolve_components(components: list[FactorComponent], exchange_class: ProvenanceClass | None, pedigree,
                        factor_hint: ProvenanceClass | None = None) -> list[ResolvedComponent]:
    out = []
    for c in components:
        eff = combine_classes(exchange_class, c.provenance_class).value if exchange_class else (c.provenance_class.value if c.provenance_class else None)
        origin = (c.provenance_class or factor_hint or ProvenanceClass.GLOBAL_PROXY).value
        out.append(ResolvedComponent(
            component_id=c.component_id, label=c.label, gas=c.gas.value, unit=c.unit, const=c.value.const, mul=list(c.value.mul),
            div=list(c.value.div), one_minus_div=list(c.value.one_minus_div),
            weight_param=(c.weight.param or c.weight.complement_of) if c.weight else None,
            weight_complement=bool(c.weight and c.weight.complement_of), uncertainty=c.uncertainty,
            provenance_class=eff or ProvenanceClass.GLOBAL_PROXY.value, source_ids=list(c.source_ids),
            characterisation_basis=c.characterisation_basis, gwp=_gwp(c.gas.value), notes=c.notes, factor_pedigree=pedigree,
            factor_origin=origin))
    return out


def _active(e: Exchange, settings: ScenarioSettings) -> bool:
    if not e.active_when:
        return True
    s = settings.model_dump()
    return all(str(s.get(k)) == v for k, v in e.active_when.items())


def is_active(e: Exchange, settings: ScenarioSettings) -> bool:
    """Whether an exchange belongs to the inventory of a scenario with these settings (its ``active_when`` conditions hold)."""
    return _active(e, settings)


def resolve(ps: ProductSystem, scenario: Scenario, extra_param_overrides: dict[str, float] | None = None,
            factor_library: dict[str, EmissionFactor] | None = None) -> ResolvedInventory:
    settings = scenario.settings
    lib = factor_library if factor_library is not None else reference.factors()
    warnings: list[dict] = []

    # ---- parameters -------------------------------------------------------------------
    params: dict[str, ResolvedParam] = {}
    for p in ps.parameters:
        params[p.param_id] = ResolvedParam(p.param_id, p.label, p.value, p.unit, p.data_status.value, list(p.source_ids), p.uncertainty,
                                           p.pedigree, "PRODUCT_SYSTEM", None, p.notes)
    overrides = {**scenario.parameter_overrides, **(extra_param_overrides or {})}
    for pid, val in overrides.items():
        if pid not in params:
            # allow overriding electricity-model parameters (e.g. direction tests) later
            continue
        src = next((p for p in ps.parameters if p.param_id == pid), None)
        if src is not None and not src.scenario_overridable and pid in scenario.parameter_overrides:
            raise ScenarioError(f"Parameter '{pid}' is not scenario-overridable")
        if src is not None:
            if src.min_value is not None and val < src.min_value:
                raise ScenarioError(f"Override {pid}={val} below minimum {src.min_value}")
            if src.max_value is not None and val > src.max_value:
                raise ScenarioError(f"Override {pid}={val} above maximum {src.max_value}")
        rp = params[pid]
        params[pid] = ResolvedParam(rp.param_id, rp.label, float(val), rp.unit, DataStatus.ASSUMPTION.value if val != rp.value else rp.data_status,
                                    rp.source_ids, UncertaintySpec(kind=DistributionKind.FIXED) if val != rp.value else rp.uncertainty,
                                    rp.pedigree, "SCENARIO_OVERRIDE" if val != rp.value else rp.origin, rp.value, rp.notes)

    # ---- electricity ------------------------------------------------------------------
    electricity: dict[str, dict] = {}
    elec_factors: dict[str, ResolvedFactor] = {}
    needed_locations = set()
    for e in ps.exchanges:
        if e.factor_id and e.factor_id.startswith("ELECTRICITY:") and _active(e, settings):
            needed_locations.add(e.factor_id.split(":", 1)[1])
    location_map = {}
    for loc in sorted(needed_locations):
        target = settings.electricity_location_override or loc
        location_map[loc] = target
        try:
            er = resolve_electricity(target, settings)
        except ElectricityModelError as exc:
            raise ScenarioError(str(exc)) from exc
        for pid, p in er.parameters.items():
            if pid not in params:
                params[pid] = ResolvedParam(pid, p.label, p.value, p.unit, p.data_status.value, list(p.source_ids), p.uncertainty, p.pedigree,
                                            "ELECTRICITY_MODEL", None, p.notes)
        electricity[loc] = {"resolved_location": target, "label": er.label, "factor_id": er.factor_id, **er.explanation}
        elec_factors[loc] = ResolvedFactor(er.factor_id, er.label, "kgCO2e/kWh", [], er.data_status.value,
                                           sorted({s for c in er.components for s in c.source_ids}), None, None, er.explanation)
        elec_factors[loc]._raw_components = er.components  # type: ignore[attr-defined]
    # electricity-model parameter overrides (used by direction tests / sensitivity)
    for pid, val in (extra_param_overrides or {}).items():
        if pid in params and params[pid].origin == "ELECTRICITY_MODEL":
            rp = params[pid]
            params[pid] = ResolvedParam(rp.param_id, rp.label, float(val), rp.unit, rp.data_status, rp.source_ids,
                                        UncertaintySpec(kind=DistributionKind.FIXED), rp.pedigree, "TEST_OVERRIDE", rp.value, rp.notes)

    # ---- exchanges --------------------------------------------------------------------
    out: list[ResolvedExchange] = []
    for e in ps.exchanges:
        if not _active(e, settings):
            out.append(ResolvedExchange(e, "INACTIVE", "Inactive in this scenario: applies only when " + "; ".join(f"{k.replace('_', ' ')} = {v}" for k, v in (e.active_when or {}).items()), None, e.quantity.canonical_unit, None,
                                        e.provenance_class.value if e.provenance_class else None))
            continue
        if settings.scope_level_filter is not None and e.scope_level != ScopeLevel(settings.scope_level_filter):
            out.append(ResolvedExchange(e, "INACTIVE", f"Outside scope filter {settings.scope_level_filter}", None, e.quantity.canonical_unit,
                                        None, e.provenance_class.value if e.provenance_class else None))
            continue
        q = e.quantity
        qval: float | None = None
        if q.mode == "LITERAL":
            qval = float(q.canonical_value)
        elif q.mode == "PARAM":
            qval = params[q.param].value * q.multiplier
        elif q.mode == "TRANSPORT":
            qval = params[q.mass_param].value / 1000.0 * params[q.distance_param].value
        if e.excluded:
            out.append(ResolvedExchange(e, "EXCLUDED", e.exclusion.reason if e.exclusion else "excluded", qval, q.canonical_unit, None,
                                        e.provenance_class.value if e.provenance_class else None))
            continue
        if e.data_status == DataStatus.UNRESOLVED or q.mode == "UNRESOLVED" or not e.factor_id:
            reason = e.limitations or "Unresolved quantity or factor"
            out.append(ResolvedExchange(e, "UNRESOLVED", reason, qval, q.canonical_unit, None, e.provenance_class.value if e.provenance_class else None))
            continue
        # factor
        fid = e.factor_id
        cls = e.provenance_class
        if fid.startswith("ELECTRICITY:"):
            loc = fid.split(":", 1)[1]
            rf = elec_factors[loc]
            comps = _resolve_components(rf._raw_components, cls, None)  # type: ignore[attr-defined]
            factor = ResolvedFactor(rf.factor_id, rf.name, "kgCO2e/kWh", comps, rf.data_status, rf.source_ids, None, None, rf.explanation)
            if rf.data_status == DataStatus.ASSUMPTION.value:
                warnings.append({"code": "ELECTRICITY_USER_ASSUMPTION", "exchange_id": e.exchange_id,
                                 "message": "Electricity factor is a user-defined assumption (labelled in UI and exports)."})
        else:
            if e.flow_category.value == "TRANSPORT" and fid == "EF-ROAD-HDV-IN" and settings.domestic_leg_mode == "RAIL":
                out.append(ResolvedExchange(e, "UNRESOLVED",
                                            "Rail selected for the domestic leg, but no traceable Indian rail freight factor is in the source register. "
                                            "Excluded with a warning (never zero) — add a sourced rail factor to enable.",
                                            qval, q.canonical_unit, None, cls.value if cls else None))
                continue
            if fid not in lib:
                out.append(ResolvedExchange(e, "UNRESOLVED", f"Factor '{fid}' not in the factor library", qval, q.canonical_unit, None,
                                            cls.value if cls else None))
                continue
            f = lib[fid]
            try:
                U.check_factor_applies(q.canonical_unit, f.unit)
            except U.UnitError as exc:
                out.append(ResolvedExchange(e, "UNRESOLVED", f"Unit mismatch: {exc}", qval, q.canonical_unit, None, cls.value if cls else None))
                warnings.append({"code": "UNIT_MISMATCH", "exchange_id": e.exchange_id, "message": str(exc)})
                continue
            missing = [p for c in f.components for p in [*c.value.params(), *([c.weight.param or c.weight.complement_of] if c.weight else [])] if p not in params]
            if missing:
                out.append(ResolvedExchange(e, "UNRESOLVED", f"Missing parameters for factor {fid}: {missing}", qval, q.canonical_unit, None,
                                            cls.value if cls else None))
                continue
            factor = ResolvedFactor(f.factor_id, f.name, f.unit, _resolve_components(f.components, cls, f.pedigree, f.provenance_hint), f.data_status.value,
                                    list(f.source_ids), f.pedigree, f.limitations)
        out.append(ResolvedExchange(e, "INCLUDED", None, qval, q.canonical_unit, factor, cls.value if cls else None))

    if settings.material_sourcing == "INDIA_LOCALISED" and not any((e.active_when or {}).get("material_sourcing") == "INDIA_LOCALISED" for e in ps.exchanges):
        warnings.append({"code": "NO_LOCALISED_ALTERNATIVES",
                         "message": "India-localised cell materials were selected, but this product system has no India-made material alternatives yet: "
                                    "only the cell-manufacturing location changes."})
    inv = ResolvedInventory(ps, scenario, settings, params, out, electricity, warnings)
    if settings.scope_level_filter is None:
        for loc, target in location_map.items():
            if target != loc:
                warnings.append({"code": "ELECTRICITY_LOCATION_OVERRIDE", "message": f"Electricity for {loc} overridden to {target}"})
    return inv


def diff_resolved(a: ResolvedInventory, b: ResolvedInventory) -> dict:
    """Return only the variables that changed between two resolved inventories (Journey B)."""
    changes: list[dict] = []
    sa, sb = a.settings.model_dump(), b.settings.model_dump()
    for k in sorted(set(sa) | set(sb)):
        if sa.get(k) != sb.get(k):
            changes.append({"kind": "SETTING", "key": k, "from": sa.get(k), "to": sb.get(k)})
    for pid in sorted(set(a.params) | set(b.params)):
        va = a.params[pid].value if pid in a.params else None
        vb = b.params[pid].value if pid in b.params else None
        if va != vb:
            label = (b.params.get(pid) or a.params.get(pid)).label
            unit = (b.params.get(pid) or a.params.get(pid)).unit
            changes.append({"kind": "PARAMETER", "key": pid, "label": label, "unit": unit, "from": va, "to": vb})
    ea = {e.exchange_id: e.status for e in a.exchanges}
    eb = {e.exchange_id: e.status for e in b.exchanges}
    for eid in sorted(set(ea) | set(eb)):
        if ea.get(eid) != eb.get(eid):
            name = next((e.exchange.flow_name for e in b.exchanges if e.exchange_id == eid), eid)
            changes.append({"kind": "EXCHANGE_STATUS", "key": eid, "label": name, "from": ea.get(eid), "to": eb.get(eid)})
    for loc in sorted(set(a.electricity) | set(b.electricity)):
        la, lb = a.electricity.get(loc, {}).get("label"), b.electricity.get(loc, {}).get("label")
        if la != lb:
            changes.append({"kind": "ELECTRICITY", "key": loc, "from": la, "to": lb})
    return {"changes": changes, "count": len(changes)}


def clone_scenario(s: Scenario, **updates: Any) -> Scenario:
    d = copy.deepcopy(s.model_dump())
    for k, v in updates.items():
        if k == "settings":
            d["settings"].update(v)
        elif k == "parameter_overrides":
            d["parameter_overrides"].update(v)
        else:
            d[k] = v
    return Scenario.model_validate(d)


__all__ = ["resolve", "diff_resolved", "scenario_from_template", "clone_scenario", "component_ef", "component_gas_amount", "Gas"]
