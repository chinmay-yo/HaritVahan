"""Resolve the cars module's input recipes against the source register.

data/reference/vehicles.json never copies a number from a source. Each value is a recipe that points at a
(source_id, key) pair in data/reference/sources.json, at a component of a registered emission factor, or combines
such values (mean, unit conversion, per-kWh, a battery-size adjustment). Literals are allowed only for flagged
ASSUMPTION ranges. Resolving a recipe returns the number together with its provenance, so every figure the cars
module shows can be traced back to a locator in the register.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache
from typing import Any

from .. import reference


class VehicleDataError(ValueError):
    pass


@dataclass(frozen=True)
class Value:
    """A resolved input: the number, an optional range and where it came from."""

    value: float
    unit: str | None = None
    low: float | None = None
    high: float | None = None
    provenance_class: str | None = None
    data_status: str = "SOURCED"
    source_ids: tuple[str, ...] = ()
    note: str | None = None
    derivation: str | None = None
    inputs: tuple[dict, ...] = field(default_factory=tuple)

    def as_dict(self) -> dict[str, Any]:
        return {"value": self.value, "unit": self.unit, "low": self.low, "high": self.high,
                "provenance_class": self.provenance_class, "data_status": self.data_status,
                "source_ids": list(self.source_ids), "note": self.note, "derivation": self.derivation,
                "inputs": list(self.inputs)}


@lru_cache(maxsize=1)
def _register() -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for sid, rec in reference.sources().items():
        out[sid] = {v.key: v for v in rec.values_used}
    return out


@dataclass(frozen=True)
class OverlayValue:
    """A value recorded for a car added through the workbench (ADR-0015): same shape as a register entry."""

    key: str
    value: float
    unit: str
    locator: str


def register_value(source_id: str, key: str, overlay: dict[str, dict[str, Any]] | None = None):
    """The value a recipe points at: the register first, then values recorded with cars added in the workbench."""
    if overlay and key in overlay.get(source_id, {}):
        return overlay[source_id][key]
    reg = _register()
    if source_id not in reg and not (overlay and source_id in overlay):
        raise VehicleDataError(f"Unknown source '{source_id}'")
    if key not in reg.get(source_id, {}):
        raise VehicleDataError(f"Source '{source_id}' has no value '{key}'")
    return reg[source_id][key]


def overlay_from(values: list[dict] | None) -> dict[str, dict[str, OverlayValue]]:
    """{source_id: {key: value}} from the value records stored with added cars."""
    out: dict[str, dict[str, OverlayValue]] = {}
    for v in values or []:
        out.setdefault(v["source_id"], {})[v["key"]] = OverlayValue(v["key"], float(v["value"]), v["unit"], v["locator"])
    return out


def factor_component_value(ref: str) -> tuple[float, str, list[str]]:
    """'EF-AL-IAI:primary' -> (14.8, unit, source ids) from the registered factor library."""
    fid, _, comp_id = ref.partition(":")
    lib = reference.factors()
    if fid not in lib:
        raise VehicleDataError(f"Unknown factor '{fid}'")
    f = lib[fid]
    for c in f.components:
        if c.component_id == (comp_id or c.component_id):
            if c.value.mul or c.value.div or c.value.one_minus_div:
                raise VehicleDataError(f"Factor component {ref} is parameterised; the cars module needs a constant")
            return float(c.value.const), c.unit, list(dict.fromkeys(list(c.source_ids) + list(f.source_ids)))
    raise VehicleDataError(f"Factor '{fid}' has no component '{comp_id}'")


@dataclass
class Context:
    battery_kwh: float | None = None
    pack_specific_energy: float | None = None
    peer_ratio: tuple[float, float, float] | None = None  # mean, min, max claimed-to-real ratio (electric cars)
    peer_ratio_other: tuple[float, float, float] | None = None  # the same for hybrid and combustion cars
    overlay: dict[str, dict[str, Any]] | None = None  # values recorded with cars added in the workbench


def _num(spec: Any, ctx: Context) -> tuple[float, list[str], list[dict], str]:
    """Evaluate a recipe to (value, source ids, input records, derivation text)."""
    if spec is None:
        raise VehicleDataError("Missing value")
    if isinstance(spec, (int, float)):
        raise VehicleDataError("Bare numbers are not allowed in vehicles.json; use a recipe or a flagged literal")
    if "literal" in spec:
        if not spec.get("literal"):
            raise VehicleDataError("Literal values must set literal: true")
        return float(spec["value"]), [], [], f"{spec['value']} (stated range bound)"
    if "eol_ref" in spec:
        mat, _, field_ = spec["eol_ref"].partition(":")
        for c in reference.eol()["credits"]:
            if mat in c["material_keys"] and field_ in c:
                v = float(c[field_])
                return v, list(c["source_ids"]), [{"label": f"eol.json {mat} {field_}", "value": v}], f"{v} [eol.json {mat} {field_}]"
        raise VehicleDataError(f"eol.json has no {field_} for {mat}")
    if "factor_ref" in spec:
        v, _unit, sids = factor_component_value(spec["factor_ref"])
        return v, sids, [{"label": spec["factor_ref"], "value": v, "factor_ref": spec["factor_ref"]}], f"factor {spec['factor_ref']}"
    if "source" in spec:
        sv = register_value(spec["source"], spec["key"], ctx.overlay)
        v = float(sv.value)
        text = f"{sv.value} {sv.unit} [{spec['source']}:{spec['key']}]"
        if "scale" in spec:
            v *= float(spec["scale"])
            text += f" x {spec['scale']}"
        if spec.get("per") == "battery_kwh":
            if not ctx.battery_kwh:
                raise VehicleDataError("'per: battery_kwh' needs the vehicle's battery size")
            v /= ctx.battery_kwh
            text += f" / {ctx.battery_kwh:g} kWh"
        rec = {"label": spec.get("label") or spec["key"], "value": v, "source_id": spec["source"], "key": spec["key"],
               "raw": sv.value, "raw_unit": sv.unit, "locator": sv.locator}
        return v, [spec["source"]], [rec], text
    if "mean" in spec:
        parts = [_num(s, ctx) for s in spec["mean"]]
        v = sum(p[0] for p in parts) / len(parts)
        sids = [s for p in parts for s in p[1]]
        inputs = []
        for s, p in zip(spec["mean"], parts):
            label = s.get("label") if isinstance(s, dict) else None
            if label and len(p[2]) != 1:
                inputs.append({"label": label, "value": p[0], "source_id": p[1][0] if p[1] else None, "parts": p[2]})
            elif label:
                inputs.append({**p[2][0], "label": label})
            else:
                inputs.extend(p[2])
        return v, sids, inputs, "mean of " + "; ".join(p[3] for p in parts)
    if "pack_delta_kwh" in spec:
        base, sids, inputs, text = _num(spec["base"], ctx)
        if not ctx.pack_specific_energy:
            raise VehicleDataError("A battery-size adjustment needs the pack specific energy")
        d = float(spec["pack_delta_kwh"]) / ctx.pack_specific_energy
        return base + d, sids + ["SRC-HV-VEHICLE-ASSUMPTIONS"], inputs, f"{text} {'+' if d >= 0 else '-'} {abs(spec['pack_delta_kwh'])} kWh / {ctx.pack_specific_energy} kWh/kg"
    if "peer_ratio" in spec:
        claimed, sids, inputs, text = _num(spec["peer_ratio"], ctx)
        if spec.get("basis") == "per_unit":  # km/l or km/kg: hybrid and combustion cars
            if not ctx.peer_ratio_other:
                raise VehicleDataError("A peer-ratio estimate needs the other cars' measured ratios")
            mean = ctx.peer_ratio_other[0]
            return claimed / mean, sids, inputs, f"{text} / {mean:.3f} (claimed-to-real ratio of the other hybrid and combustion cars)"
        if not ctx.peer_ratio or not ctx.battery_kwh:
            raise VehicleDataError("A peer-ratio estimate needs the other EVs' measured ratios")
        mean = ctx.peer_ratio[0]
        return claimed / mean / ctx.battery_kwh, sids, inputs, f"{text} / {mean:.3f} (peer claimed-to-real ratio) / {ctx.battery_kwh:g} kWh"
    if "mix" in spec:
        m = spec["mix"]
        pv, ps, pi, _ = _num(m["primary"], ctx)
        sv_, ss, si, _ = _num(m["secondary"], ctx)
        share, sh_s, sh_i, _ = _num(m["share_secondary"], ctx)
        v = share * sv_ + (1 - share) * pv
        return v, ps + ss + sh_s, pi + si + sh_i, f"{share:g} x {sv_:g} + {1 - share:g} x {pv:g}"
    raise VehicleDataError(f"Unrecognised recipe: {sorted(spec)}")


def resolve(spec: dict | None, ctx: Context | None = None, unit: str | None = None) -> Value | None:
    if spec is None:
        return None
    ctx = ctx or Context()
    v, sids, inputs, text = _num(spec, ctx)
    low = _num(spec["low"], ctx)[0] if spec.get("low") else None
    high = _num(spec["high"], ctx)[0] if spec.get("high") else None
    extra = list(spec.get("source_ids", []))
    for bound in ("low", "high"):
        if isinstance(spec.get(bound), dict):
            extra += _num(spec[bound], ctx)[1]
    status = spec.get("data_status") or ("ASSUMPTION" if all(s == "SRC-HV-VEHICLE-ASSUMPTIONS" for s in sids) and sids else "SOURCED")
    if status not in ("SOURCED", "ASSUMPTION"):
        raise VehicleDataError(f"Unsupported data status {status}")
    if sids == [] and status != "ASSUMPTION":
        raise VehicleDataError("Values without a source must be flagged ASSUMPTION")
    # Generic engineering values from the team's assumptions register are global proxies unless the recipe says
    # otherwise; nothing is shown as unresolved for want of a label.
    pclass = spec.get("provenance_class") or ("GLOBAL_PROXY" if sids and all(s == "SRC-HV-VEHICLE-ASSUMPTIONS" for s in sids) else None)
    return Value(value=v, unit=unit or spec.get("unit") or (inputs[0].get("raw_unit") if len(inputs) == 1 and "scale" not in spec and "per" not in spec else None),
                 low=low, high=high, provenance_class=pclass, data_status=status,
                 source_ids=tuple(dict.fromkeys(sids + extra)), note=spec.get("note"), derivation=text, inputs=tuple(inputs))


def assumption(key: str, unit: str | None = None) -> Value:
    """Shorthand for a value from the vehicle assumptions register."""
    return resolve({"source": "SRC-HV-VEHICLE-ASSUMPTIONS", "key": key, "data_status": "ASSUMPTION", "provenance_class": "GLOBAL_PROXY"}, unit=unit)


def dataset() -> dict:
    return reference.vehicles()


def clear() -> None:
    _register.cache_clear()
