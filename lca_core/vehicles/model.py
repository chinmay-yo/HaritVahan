"""Screening cradle-to-grave model for popular Indian cars (cars module, ADR-0014).

Per car, over a chosen lifetime distance:

* production   - each component's mass x its material split x material factors, plus the traction battery from
                 the workbench's own pack results (kg CO2e per kWh) and one Indian per-vehicle assembly figure;
* use          - real-world consumption x fuel well-to-wheel factors (IPCC defaults, E20 petrol), or electricity
                 at the plug x the delivered grid factor from the workbench's electricity model;
* maintenance  - replacement tyres, 12 V batteries, engine oil and fluids;
* end of life  - a recyclability index out of 10 and a recovery credit, reported separately and never netted.

Component masses come from generic templates scaled to each car's kerb weight; they are screening estimates,
not teardown data. Every formula accepts floats or numpy arrays, so the same code gives the deterministic result
and the vectorised Monte Carlo (shared draws across cars, so pairwise probabilities are meaningful).
"""
from __future__ import annotations

import json
import math
import zlib
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import numpy as np

from .. import reference
from ..calculation import calculate
from ..scenarios import resolve as resolve_inventory, scenario_from_template
from ..scenarios.electricity import resolve_electricity
from ..uncertainty.montecarlo import DEFAULT_RUNS, DEFAULT_SEED, run_monte_carlo
from .data import Context, Value, VehicleDataError, assumption, dataset, factor_component_value, overlay_from, resolve

GRIDS = ("today", "decarbonising", "solar")
GROUP_OF = {"BEV": "electric", "HEV": "hybrid", "PETROL": "combustion", "DIESEL": "combustion", "CNG": "combustion"}
POWERTRAIN_LABEL = {"BEV": "Battery electric", "HEV": "Strong hybrid", "PETROL": "Petrol", "DIESEL": "Diesel", "CNG": "CNG"}
RW_UNIT = {"BEV": "km/kWh", "HEV": "km/l", "PETROL": "km/l", "DIESEL": "km/l", "CNG": "km/kg"}
FUEL_UNIT = {"BEV": "kWh", "HEV": "l", "PETROL": "l", "DIESEL": "l", "CNG": "kg"}
LIFETIME_MIN, LIFETIME_MAX = 50_000, 400_000
CURVE_MAX_KM, CURVE_STEP_KM = 300_000, 5_000
BREAKEVEN_MAX_KM = 600_000
GLIDER = ("body", "chassis", "wheels", "glazing", "interior", "electrical", "hvac")
COMPONENT_ORDER = ("traction_battery", "edu", "hv_kit", "engine", "etransaxle", "pcu", "gearbox", "fuel_exhaust",
                   "body", "chassis", "wheels", "glazing", "interior", "electrical", "hvac", "fluids")


class VehicleModelError(ValueError):
    pass


# ---------------------------------------------------------------------------------------------------------------
# shared inputs
# ---------------------------------------------------------------------------------------------------------------
@lru_cache(maxsize=1)
def grid_today() -> dict:
    """Delivered India grid factor from the workbench's electricity model (baseline scenario settings)."""
    settings = scenario_from_template("TPL-BASELINE").settings
    er = resolve_electricity("IN", settings)
    gwp = reference.gwp()["factors"]
    parts = {"plant_co2": 0.0, "plant_non_co2": 0.0, "fuel_chain": 0.0}
    for c in er.components:
        v = c.value.const
        for pid in c.value.mul:
            v *= er.parameters[pid].value
        for pid in c.value.div:
            v /= er.parameters[pid].value
        for pid in c.value.one_minus_div:
            v /= 1.0 - er.parameters[pid].value
        v *= gwp[c.gas.value]
        cid = c.component_id.lower()
        key = "plant_co2" if cid.startswith("co2") else "plant_non_co2" if ("ch4" in cid or "n2o" in cid) else "fuel_chain"
        parts[key] += v
    total = sum(parts.values())
    td = float(er.parameters["td_loss_fraction_IN"].value)
    sources = sorted({s for c in er.components for s in c.source_ids} | {s for p in er.parameters.values() for s in p.source_ids})
    return {"factor": total, "td": td, "shares": {k: v / total for k, v in parts.items()}, "label": er.label,
            "edition": settings.cea_edition, "td_option": settings.td_loss_option, "source_ids": sources}


@lru_cache(maxsize=1)
def pack_factors() -> dict:
    """kg CO2e per kWh of pack from the workbench's own LFP and NMC811 case studies, with Monte Carlo spread."""
    out = {}
    for chem, psid in (("LFP", "PS-LFP-E2W3W-PACK"), ("NMC811", "PS-NMC811-E2W3W-PACK")):
        inv = resolve_inventory(reference.case_study(psid), scenario_from_template("TPL-BASELINE"))
        res = calculate(inv)
        det = float(res["total"]["value"])
        # Contribution-weighted provenance of the pack result (ADR-0007), so the car's battery node is classed honestly.
        shares = {row["key"]: float(row["share"]) for row in res["contributions"]["by_provenance"]}
        try:
            mc = run_monte_carlo(inv, runs=2000, seed=DEFAULT_SEED)
            lo, hi = float(mc["statistics"]["p5"]), float(mc["statistics"]["p95"])
        except Exception:  # pragma: no cover - defensive: fall back to +/-8 %
            lo, hi = det * 0.92, det * 1.08
        out[chem] = {"value": det, "low": min(lo, det), "high": max(hi, det), "product_system_id": psid, "unit": "kgCO2e/kWh",
                     "scenario": "Baseline (CEA FY2025-26)", "provenance_shares": shares,
                     "provenance_class": max(shares, key=lambda k: shares[k]) if shares else "GLOBAL_PROXY"}
    return out


@lru_cache(maxsize=1)
def materials() -> dict[str, dict]:
    ds = dataset()
    out = {}
    for mid, m in ds["materials"].items():
        out[mid] = {"label": m["label"], "factor": resolve(m["factor"], unit="kgCO2e/kg") if m.get("factor") else None,
                    "recovery": resolve(m["recovery"], unit="fraction"), "credit": m.get("credit")}
    return out


@lru_cache(maxsize=1)
def fuels() -> dict:
    """Per-unit (litre or kg) emission parts for each fuel, from IPCC defaults and the stated WTT values."""
    g = reference.gwp()["factors"]
    ip = lambda k: resolve({"source": "SRC-IPCC-2006-V2-CH3", "key": k}).value  # noqa: E731
    a = lambda k: assumption(k).value  # noqa: E731
    e20 = resolve({"source": "SRC-PIB-EBP-2026", "key": "ebp_blend_pct_2025_26", "scale": 0.01}).value
    wtt_oil = (resolve({"source": "SRC-RSC-JEC-UPSTREAM", "key": "crude_upstream_gco2e_per_mj"}).value
               + resolve({"source": "SRC-RSC-JEC-UPSTREAM", "key": "crude_transport_gco2e_per_mj"}).value
               + resolve({"source": "SRC-SBTI-OG-ANNEXD", "key": "india_refining_gco2e_per_mj"}).value
               + a("distribution_gco2e_per_mj"))
    petrol_mj_l = a("petrol_density") * ip("ncv_gasoline")
    ethanol_mj_l = a("ethanol_density") * ip("ncv_biogasoline")
    diesel_mj_l = a("diesel_density") * ip("ncv_diesel")
    cng_mj_kg = ip("ncv_natural_gas")
    nonco2 = {"gasoline": (ip("ch4_gasoline_ldv") * g["CH4_FOSSIL"] + ip("n2o_gasoline_ldv") * g["N2O"]) / 1e6,
              "diesel": (ip("ch4_diesel") * g["CH4_FOSSIL"] + ip("n2o_diesel") * g["N2O"]) / 1e6,
              "cng": (ip("ch4_cng") * g["CH4_FOSSIL"] + ip("n2o_cng") * g["N2O"]) / 1e6}
    return {
        "e20_share": e20, "wtt_oil_g_mj": wtt_oil, "cng_wtt_g_mj": a("cng_wtt_gco2e_per_mj"), "ethanol_g_mj": a("ethanol_lc_gco2e_per_mj"),
        "petrol": {"fossil_mj": (1 - e20) * petrol_mj_l, "ethanol_mj": e20 * ethanol_mj_l, "co2_kg_mj": ip("co2_gasoline") / 1e6, "nonco2_kg_mj": nonco2["gasoline"]},
        "diesel": {"fossil_mj": diesel_mj_l, "ethanol_mj": 0.0, "co2_kg_mj": ip("co2_diesel") / 1e6, "nonco2_kg_mj": nonco2["diesel"]},
        "cng": {"fossil_mj": cng_mj_kg, "ethanol_mj": 0.0, "co2_kg_mj": ip("co2_cng") / 1e6, "nonco2_kg_mj": nonco2["cng"]},
        "source_ids": ["SRC-IPCC-2006-V2-CH3", "SRC-PIB-EBP-2026", "SRC-RSC-JEC-UPSTREAM", "SRC-SBTI-OG-ANNEXD", "SRC-HV-VEHICLE-ASSUMPTIONS"],
    }


@lru_cache(maxsize=1)
def assembly_per_vehicle() -> Value:
    """Maruti Suzuki FY2024-25 Scope 1+2 per vehicle: (Scope 1 + Scope 2) x (GJ per vehicle / total GJ)."""
    s = lambda k: resolve({"source": "SRC-MARUTI-BRSR-FY25", "key": k}).value  # noqa: E731
    t = (s("maruti_scope1_t") + s("maruti_scope2_t")) * s("maruti_energy_gj_per_vehicle") / s("maruti_energy_gj")
    return Value(value=t * 1000.0, unit="kgCO2e/vehicle", low=t * 1000.0 * 0.7, high=t * 1000.0 * 1.3, provenance_class="INDIAN_PRIMARY",
                 data_status="SOURCED", source_ids=("SRC-MARUTI-BRSR-FY25",),
                 note="Maruti Suzuki's per-vehicle Scope 1+2 applied to every car (Indian Adapted for other makers). Toyota Kirloskar reports 100% renewable electricity, so this overstates Toyota assembly.",
                 derivation="(Scope 1 + Scope 2) x (GJ per vehicle / total GJ)")


def mean_decline_factor(rate: Any, years: Any) -> Any:
    """Average of (1 - rate)^t over a life of `years` (continuous form)."""
    k = -np.log1p(-np.asarray(rate, dtype=float))
    ky = k * np.asarray(years, dtype=float)
    with np.errstate(invalid="ignore", divide="ignore"):
        m = np.where(ky > 1e-12, (1.0 - np.exp(-ky)) / np.where(ky > 1e-12, ky, 1.0), 1.0)
    return float(m) if np.ndim(m) == 0 else m


# ---------------------------------------------------------------------------------------------------------------
# vehicles
# ---------------------------------------------------------------------------------------------------------------
@dataclass
class Vehicle:
    id: str
    brand: str
    maker: str
    model: str
    variant: str
    powertrain: str
    segment: str
    selection: dict
    kerb: Value
    battery_kwh: Value | None
    chemistry: str | None
    battery_mass: Value | None
    motor_kw: Value | None
    engine_l: Value | None
    engine_kw: Value | None
    claimed: Value
    claimed_cycle: str
    rw: Value
    gearbox_kg: Value | None
    pcu_kg: Value | None
    fuel_system: str | None
    pgm_g: Value | None
    tyre_kg: Value
    tyre_size: str
    fluids_kg: Value
    chemistry_note: str | None
    chemistry_source: str | None
    origin: str = "REGISTER"  # REGISTER (the team's list) or USER (added in the workbench, ADR-0015)
    added: dict | None = None  # when and how an added car came in

    @property
    def group(self) -> str:
        return GROUP_OF[self.powertrain]

    @property
    def name(self) -> str:
        return f"{self.brand} {self.model}"

    @property
    def rw_unit(self) -> str:
        return RW_UNIT[self.powertrain]


def _claimed_eff(v: dict, ctx: Context) -> float:
    val = resolve(v["claimed"], ctx).value
    return val / ctx.battery_kwh if v["powertrain"] == "BEV" else val


@lru_cache(maxsize=1)
def peer_ratio() -> tuple[float, float, float]:
    """Claimed-to-real ratio of the EVs that have measured real-world efficiency (used for the one that has none)."""
    ds = dataset()
    pse = assumption("pack_specific_energy").value
    ratios = []
    for v in ds["vehicles"]:
        if v["powertrain"] != "BEV" or "peer_ratio" in v["real_world"]["central"]:
            continue
        ctx = Context(pack_specific_energy=pse)
        ctx.battery_kwh = resolve(v["battery"]["kwh"], ctx).value
        rw = resolve(v["real_world"]["central"], ctx).value
        ratios.append(_claimed_eff(v, ctx) / rw)
    if not ratios:
        raise VehicleModelError("No EV with measured real-world efficiency to derive the peer ratio")
    return sum(ratios) / len(ratios), min(ratios), max(ratios)


@lru_cache(maxsize=1)
def peer_ratio_other() -> tuple[float, float, float]:
    """Claimed-to-real ratio of the hybrid and combustion cars (used for an added car with no real-world figure)."""
    ratios = []
    for v in dataset()["vehicles"]:
        if v["powertrain"] == "BEV" or "peer_ratio" in v["real_world"]["central"]:
            continue
        ctx = Context()
        ratios.append(resolve(v["claimed"], ctx).value / resolve(v["real_world"]["central"], ctx).value)
    if not ratios:
        raise VehicleModelError("No hybrid or combustion car with a measured real-world figure")
    return sum(ratios) / len(ratios), min(ratios), max(ratios)


def _resolve_vehicle(v: dict, overlay: dict | None = None) -> Vehicle:
    """One vehicles.json-style entry -> a resolved Vehicle (overlay = values recorded with cars added in the workbench)."""
    pt = v["powertrain"]
    if pt not in GROUP_OF:
        raise VehicleModelError(f"Unknown powertrain {pt}")
    pr = peer_ratio()
    ctx = Context(pack_specific_energy=assumption("pack_specific_energy").value, peer_ratio=pr, peer_ratio_other=peer_ratio_other(),
                  overlay=overlay)
    bat = v.get("battery") or {}
    kwh = resolve(bat.get("kwh"), ctx, unit="kWh") if bat else None
    ctx.battery_kwh = kwh.value if kwh else None
    rw_spec = v["real_world"]
    central = rw_spec["central"]
    rw = resolve({**central, "low": rw_spec.get("low"), "high": rw_spec.get("high"),
                  "provenance_class": rw_spec.get("provenance_class"), "data_status": rw_spec.get("data_status"),
                  "note": rw_spec.get("note")}, ctx, unit=RW_UNIT[pt])
    low, high = rw.low, rw.high
    if "peer_ratio" in central:
        claimed = resolve(central["peer_ratio"], ctx).value
        if central.get("basis") == "per_unit":
            po = ctx.peer_ratio_other
            low, high = claimed / po[2], claimed / po[1]
        else:
            low, high = claimed / (pr[2] * ctx.battery_kwh), claimed / (pr[1] * ctx.battery_kwh)
    if low is None:
        low = rw.value * 0.9
    if high is None:
        high = rw.value * 1.1
    if not (low <= rw.value <= high):
        raise VehicleModelError(f"{v['vehicle_id']}: real-world range {low:.3f}-{high:.3f} does not bracket {rw.value:.3f}")
    rw = Value(**{**rw.__dict__, "low": low, "high": high})
    sel = v["selection"]
    if sel.get("source"):
        sel_v = resolve({"source": sel["source"], "key": sel["key"]}, ctx)
        selection = {"label": sel["label"], "value": sel_v.value, "unit": sel_v.unit, "source_id": sel["source"]}
    else:  # an added car need not carry a sales figure
        selection = {"label": sel["label"], "value": None, "unit": None, "source_id": None}
    out = Vehicle(
        id=v["vehicle_id"], brand=v["brand"], maker=v["maker"], model=v["model"], variant=v["variant"], powertrain=pt,
        segment=v["segment"], selection=selection,
        kerb=resolve(v["kerb_kg"], ctx, unit="kg"), battery_kwh=kwh, chemistry=bat.get("chemistry"),
        battery_mass=resolve(bat.get("mass_kg"), ctx, unit="kg") if bat.get("mass_kg") else None,
        motor_kw=resolve(v.get("motor_kw"), ctx, unit="kW"), engine_l=resolve(v.get("engine_l"), ctx, unit="L"),
        engine_kw=resolve(v.get("engine_kw"), ctx, unit="kW"), claimed=resolve(v["claimed"], ctx),
        claimed_cycle=v["claimed"].get("cycle", ""), rw=rw, gearbox_kg=resolve(v.get("gearbox_kg"), ctx, unit="kg"),
        pcu_kg=resolve(v.get("pcu_kg"), ctx, unit="kg"), fuel_system=v.get("fuel_system"),
        pgm_g=(assumption(v.get("pgm_key") or f"pgm_g_{v['fuel_system']}", unit="g") if v.get("fuel_system") else None),
        tyre_kg=resolve(v["tyre"]["kg"], ctx, unit="kg"), tyre_size=v["tyre"]["size"], fluids_kg=resolve(v["fluids"], ctx, unit="kg"),
        chemistry_note=bat.get("chemistry_note"), chemistry_source=bat.get("chemistry_source"),
        origin=v.get("origin", "REGISTER"), added=v.get("added"))
    _check_vehicle(out)
    return out


@lru_cache(maxsize=1)
def vehicles() -> tuple[Vehicle, ...]:
    """The team's curated cars (data/reference/vehicles.json)."""
    out = []
    seen = set()
    for v in dataset()["vehicles"]:
        if v["vehicle_id"] in seen:
            raise VehicleModelError(f"Duplicate vehicle id {v['vehicle_id']}")
        seen.add(v["vehicle_id"])
        out.append(_resolve_vehicle(v))
    return tuple(out)


def parse_extra(extra: str) -> dict:
    """`extra` = canonical JSON {"vehicles": [...], "values": [...]} of the cars added in the workbench ("" = none)."""
    if not extra:
        return {"vehicles": [], "values": []}
    data = json.loads(extra)
    return {"vehicles": list(data.get("vehicles", [])), "values": list(data.get("values", []))}


def make_extra(vehicles_: list[dict], values: list[dict]) -> str:
    """Canonical, hashable form of the added cars, used as a cache key."""
    if not vehicles_:
        return ""
    return json.dumps({"vehicles": vehicles_, "values": values}, sort_keys=True, separators=(",", ":"))


@lru_cache(maxsize=16)
def fleet(extra: str = "") -> tuple[Vehicle, ...]:
    """Curated cars followed by the cars added in the workbench. Added cars never change a curated car's result."""
    base = vehicles()
    data = parse_extra(extra)
    if not data["vehicles"]:
        return base
    overlay = overlay_from(data["values"])
    seen = {v.id for v in base}
    out = list(base)
    for v in data["vehicles"]:
        if v["vehicle_id"] in seen:
            raise VehicleModelError(f"Duplicate vehicle id {v['vehicle_id']}")
        seen.add(v["vehicle_id"])
        out.append(_resolve_vehicle({**v, "origin": "USER"}, overlay))
    return tuple(out)


def _check_vehicle(v: Vehicle) -> None:
    need = {"BEV": ("battery_kwh", "motor_kw"), "HEV": ("battery_kwh", "battery_mass", "engine_l", "motor_kw", "pcu_kg", "fuel_system"),
            "PETROL": ("engine_l", "gearbox_kg", "fuel_system"), "DIESEL": ("engine_l", "gearbox_kg", "fuel_system"),
            "CNG": ("engine_l", "gearbox_kg", "fuel_system")}[v.powertrain]
    missing = [k for k in need if getattr(v, k) is None]
    if missing:
        raise VehicleModelError(f"{v.id}: missing {', '.join(missing)}")


def vehicle(vehicle_id: str, extra: str = "") -> Vehicle:
    for v in fleet(extra):
        if v.id == vehicle_id:
            return v
    raise KeyError(vehicle_id)


# ---------------------------------------------------------------------------------------------------------------
# parameters (deterministic central values; Monte Carlo replaces some with arrays)
# ---------------------------------------------------------------------------------------------------------------
@lru_cache(maxsize=16)
def central_parameters(extra: str = "") -> dict:
    """Central values. Per-car entries (kerb mass, real-world consumption) cover the curated cars and any added ones."""
    if extra:
        base = central_parameters()
        cars = fleet(extra)
        return {**base, "kerb": {v.id: v.kerb.value for v in cars}, "rw": {v.id: v.rw.value for v in cars}}
    return _central_parameters()


@lru_cache(maxsize=1)
def _central_parameters() -> dict:
    a = lambda k: assumption(k).value  # noqa: E731
    mats = materials()
    packs = pack_factors()
    g = grid_today()
    f = fuels()
    solar = resolve({"source": "SRC-IPCC-AR5-WG3-AIII", "key": "pv_rooftop_median", "scale": 0.001}).value
    decarb = resolve({"source": "SRC-IEA-ELEC-2026", "key": "india_intensity_decline_pct_pa", "scale": 0.01}).value
    P: dict[str, Any] = {
        "mf": {m: d["factor"].value for m, d in mats.items() if d["factor"]},
        "rec": {m: d["recovery"].value for m, d in mats.items()},
        "pack_LFP": packs["LFP"]["value"], "pack_NMC811": packs["NMC811"]["value"],
        "pack_overhead": a("car_pack_overhead"), "hev_li_overhead": a("hev_li_overhead"), "nimh": a("nimh_kgco2e_per_kg"),
        "pack_se": a("pack_specific_energy"), "assembly": assembly_per_vehicle().value,
        "eta": a("charging_efficiency"), "grid": g["factor"], "td": g["td"], "grid_shares": g["shares"], "decarb": decarb,
        "solar": solar, "annual_km": a("annual_km"),
        "wtt_oil": f["wtt_oil_g_mj"] / 1000.0, "wtt_cng": f["cng_wtt_g_mj"] / 1000.0, "ethanol": f["ethanol_g_mj"] / 1000.0,
        "edu_base": a("edu_base_kg"), "edu_per_kw": a("edu_kg_per_kw"), "hv_kit": a("hv_kit_kg"),
        "engine_base": a("engine_base_kg"), "engine_per_l": a("engine_kg_per_l"), "diesel_factor": a("diesel_engine_factor"),
        "etrans_base": a("etransaxle_base_kg"), "etrans_per_kw": a("etransaxle_kg_per_kw"),
        "fe_petrol": a("fuel_exhaust_petrol_kg"), "fe_diesel": a("fuel_exhaust_diesel_kg"), "fe_cng": a("fuel_exhaust_cng_kg"),
        "tyre_life": a("tyre_life_km"), "b12_life": a("battery12v_life_years"), "b12_kg": a("battery12v_kg"),
        "oil_change": a("oil_change_km"), "oil_l_per_l": a("oil_l_per_l_displacement"), "oil_density": a("oil_density"),
        "maint_fluids": a("maintenance_fluids_kg"),
        "kerb": {v.id: v.kerb.value for v in vehicles()}, "rw": {v.id: v.rw.value for v in vehicles()},
    }
    return P


def parameter_ranges() -> dict:
    return dataset()["parameter_ranges"]


# ---------------------------------------------------------------------------------------------------------------
# the model
# ---------------------------------------------------------------------------------------------------------------
def _templates() -> dict:
    return dataset()["component_templates"]


def component_masses(v: Vehicle, P: dict) -> dict[str, dict]:
    """Component id -> {mass, template}. The glider (body and interior systems) takes whatever kerb mass is left."""
    kerb = P["kerb"][v.id]
    comps: dict[str, dict] = {}

    def add(cid: str, mass: Any, tpl: str | None = None) -> None:
        comps[cid] = {"mass": mass, "tpl": tpl or cid}

    eng = lambda diesel: (P["engine_base"] + P["engine_per_l"] * v.engine_l.value) * (P["diesel_factor"] if diesel else 1.0)  # noqa: E731
    if v.powertrain == "BEV":
        add("traction_battery", v.battery_kwh.value / P["pack_se"])
        add("edu", P["edu_base"] + P["edu_per_kw"] * v.motor_kw.value)
        add("hv_kit", P["hv_kit"] + (5.0 if v.motor_kw.value > 150 else 0.0))
    elif v.powertrain == "HEV":
        add("traction_battery", v.battery_mass.value)
        add("engine", eng(False), "engine_petrol")
        add("etransaxle", P["etrans_base"] + P["etrans_per_kw"] * v.motor_kw.value)
        add("pcu", v.pcu_kg.value)
    else:
        add("engine", eng(v.powertrain == "DIESEL"), "engine_diesel" if v.powertrain == "DIESEL" else "engine_petrol")
        add("gearbox", v.gearbox_kg.value)
    if v.powertrain != "BEV":
        add("fuel_exhaust", P[f"fe_{v.fuel_system}"], f"fuel_exhaust_{v.fuel_system}")
    add("fluids", v.fluids_kg.value)
    fixed = sum(c["mass"] for c in comps.values())
    glider = kerb - fixed
    if np.any(np.asarray(glider) <= 0.3 * np.asarray(kerb)):
        raise VehicleModelError(f"{v.id}: powertrain components leave too little mass for the body ({float(np.min(glider)):.0f} kg)")
    split = dataset()["glider_split"]
    for gid in GLIDER:
        add(gid, glider * split[gid])
    return comps


def component_materials(v: Vehicle, cid: str, comp: dict) -> dict[str, Any]:
    tpl = _templates()[comp["tpl"]]
    mats = {m: comp["mass"] * f for m, f in tpl["materials"].items()}
    if cid == "fuel_exhaust" and v.pgm_g is not None:
        pgm = v.pgm_g.value / 1000.0
        mats["pgm"] = pgm
        mats["other"] = mats.get("other", 0.0) - pgm
    return mats


def battery_emissions(v: Vehicle, P: dict) -> Any:
    if v.powertrain == "BEV":
        chem = "NMC811" if (v.chemistry or "").upper().startswith("NMC") else "LFP"
        return v.battery_kwh.value * P[f"pack_{chem}"] * P["pack_overhead"]
    if (v.chemistry or "").upper() == "NIMH":
        return v.battery_mass.value * P["nimh"]
    return v.battery_kwh.value * P["pack_NMC811"] * P["hev_li_overhead"]


def use_parts_per_km(v: Vehicle, P: dict, grid: str, lifetime_km: float) -> dict[str, Any]:
    """kg CO2e per km, split into the parts shown in the network view."""
    rw = P["rw"][v.id]
    if v.powertrain == "BEV":
        e_b = 1.0 / rw
        e_p = e_b / P["eta"]
        if grid == "solar":
            F = P["solar"]
            return {"solar_pv": e_b * F, "charging_losses": (e_p - e_b) * F}
        F = P["grid"]
        if grid == "decarbonising":
            F = F * mean_decline_factor(P["decarb"], lifetime_km / P["annual_km"])
        busbar = e_b * F * (1.0 - P["td"])
        sh = P["grid_shares"]
        return {"plant_co2": busbar * sh["plant_co2"], "plant_non_co2": busbar * sh["plant_non_co2"],
                "fuel_chain": busbar * sh["fuel_chain"], "grid_losses": e_b * F * P["td"], "charging_losses": (e_p - e_b) * F}
    f = fuels()["diesel" if v.powertrain == "DIESEL" else "cng" if v.powertrain == "CNG" else "petrol"]
    unit_per_km = 1.0 / rw
    energy = f["fossil_mj"] + f["ethanol_mj"]
    wtt = P["wtt_cng"] if v.powertrain == "CNG" else P["wtt_oil"]
    parts = {"tailpipe_co2": f["fossil_mj"] * f["co2_kg_mj"] * unit_per_km,
             "tailpipe_non_co2": energy * f["nonco2_kg_mj"] * unit_per_km,
             "fuel_supply": f["fossil_mj"] * wtt * unit_per_km}
    if f["ethanol_mj"]:
        parts["ethanol_supply"] = f["ethanol_mj"] * P["ethanol"] * unit_per_km
    return parts


def maintenance_parts(v: Vehicle, P: dict, km: Any, lifetime_km: float) -> dict[str, Any]:
    mf = P["mf"]
    tpl = _templates()
    ef = lambda t: sum(frac * mf[m] for m, frac in tpl[t]["materials"].items())  # noqa: E731
    tyres = np.maximum(0.0, km / P["tyre_life"] - 1.0) * 4.0 * v.tyre_kg.value * ef("tyre")
    years = km / P["annual_km"]
    b12 = np.maximum(0.0, years / P["b12_life"] - 1.0) * P["b12_kg"] * ef("battery_12v")
    oil = 0.0 if v.powertrain == "BEV" else (km / P["oil_change"]) * P["oil_l_per_l"] * v.engine_l.value * P["oil_density"] * mf["fluids"]
    fluids = P["maint_fluids"] * mf["fluids"] * (km / lifetime_km)
    return {"tyres": tyres, "battery_12v": b12, "oil_fluids": oil + fluids}


def evaluate(v: Vehicle, P: dict, grid: str, lifetime_km: float) -> dict[str, Any]:
    """Core numbers for one car (floats, or arrays when P holds Monte Carlo draws)."""
    if grid not in GRIDS:
        raise VehicleModelError(f"Unknown grid scenario '{grid}'")
    comps = component_masses(v, P)
    comp_em: dict[str, Any] = {}
    for cid, c in comps.items():
        if cid == "traction_battery":
            comp_em[cid] = battery_emissions(v, P)
        else:
            mats = component_materials(v, cid, c)
            comp_em[cid] = sum(mass * P["mf"][m] for m, mass in mats.items())
    production = sum(comp_em.values()) + P["assembly"]
    use_km = use_parts_per_km(v, P, grid, lifetime_km)
    use = sum(use_km.values()) * lifetime_km
    maint = maintenance_parts(v, P, lifetime_km, lifetime_km)
    maintenance = sum(maint.values())
    total = production + use + maintenance
    battery = comp_em.get("traction_battery", 0.0)
    return {"components": comps, "component_em": comp_em, "production": production, "battery": battery, "assembly": P["assembly"],
            "use_parts_km": use_km, "use": use, "maintenance_parts": maint, "maintenance": maintenance, "total": total,
            "g_per_km": total / lifetime_km * 1000.0}


def cumulative_curve(v: Vehicle, P: dict, grid: str, lifetime_km: float, kms: np.ndarray) -> np.ndarray:
    """kg CO2e after each distance in `kms` (production up front, then use and maintenance as they accrue)."""
    r = evaluate(v, P, grid, lifetime_km)
    if v.powertrain == "BEV" and grid == "decarbonising":
        e_p = 1.0 / P["rw"][v.id] / P["eta"]
        k = -math.log1p(-P["decarb"])
        y = kms / P["annual_km"]
        use = e_p * P["grid"] * P["annual_km"] * ((1.0 - np.exp(-k * y)) / k if k > 0 else y)
    else:
        rate = sum(use_parts_per_km(v, P, grid, lifetime_km).values())
        use = rate * kms
    m = maintenance_parts(v, P, kms, lifetime_km)
    return r["production"] + use + sum(m.values())


def breakeven_km(a: Vehicle, b: Vehicle, P: dict, grid: str, lifetime_km: float) -> float | None:
    """Distance at which car `a`'s cumulative emissions fall to car `b`'s (None if not within 600,000 km)."""
    kms = np.arange(0, BREAKEVEN_MAX_KM + 1, 1000, dtype=float)
    d = cumulative_curve(a, P, grid, lifetime_km, kms) - cumulative_curve(b, P, grid, lifetime_km, kms)
    if d[0] <= 0:
        return 0.0
    idx = np.nonzero(d <= 0)[0]
    if not len(idx):
        return None
    i = int(idx[0])
    x0, x1, y0, y1 = kms[i - 1], kms[i], d[i - 1], d[i]
    return float(x0 + (x1 - x0) * y0 / (y0 - y1))


def end_of_life(v: Vehicle, P: dict) -> dict:
    """Recyclability index out of 10 (mass recovered as material / kerb mass) and the avoided-burden credit."""
    comps = component_masses(v, P)
    mats = materials()
    rec = P["rec"]
    by_mat: dict[str, float] = {}
    by_comp = []
    for cid in COMPONENT_ORDER:
        if cid not in comps:
            continue
        cm = component_materials(v, cid, comps[cid])
        mass = float(comps[cid]["mass"])
        recovered = sum(float(m) * rec[k] for k, m in cm.items())
        for k, m in cm.items():
            by_mat[k] = by_mat.get(k, 0.0) + float(m)
        by_comp.append({"component": cid, "label": _templates()[comps[cid]["tpl"]]["label"], "mass_kg": mass,
                        "recovered_kg": recovered, "index": 10.0 * recovered / mass if mass else 0.0})
    kerb = float(P["kerb"][v.id])
    rows = []
    for k, m in sorted(by_mat.items(), key=lambda kv: -kv[1]):
        rows.append({"material": k, "label": mats[k]["label"], "mass_kg": m, "recovery_rate": rec[k], "recovered_kg": m * rec[k],
                     "lost_kg": m * (1.0 - rec[k]), "share_of_kerb": m / kerb})
    recovered = sum(r["recovered_kg"] for r in rows)
    credit_rows = []
    for k in ("steel", "aluminium"):
        spec = mats[k]["credit"]
        if not spec or k not in by_mat:
            continue
        prim = resolve(spec["primary"]).value
        sec = resolve(spec["secondary"]).value
        rc = resolve(spec["recycled_content"]).value
        net = max(0.0, rec[k] - rc) * by_mat[k]
        credit_rows.append({"material": k, "label": mats[k]["label"], "net_scrap_kg": net, "credit_kg": net * (prim - sec),
                            "primary": prim, "secondary": sec, "recycled_content": rc, "source_ids": spec.get("source_ids", [])})
    return {"index": 10.0 * recovered / kerb, "recovered_kg": recovered, "lost_kg": kerb - recovered, "kerb_kg": kerb,
            "by_material": rows, "by_component": by_comp, "credit_kg": sum(c["credit_kg"] for c in credit_rows), "credit": credit_rows,
            "not_credited": ["Copper, stainless steel and battery active materials are not credited (no open secondary factors; conservative, as in the pack model)."],
            "method": "Mass recovered as material at end of life divided by kerb mass, x 10. Energy recovery does not count. Recovery rates describe Indian practice today, mostly informal dismantling; the traction battery uses the BWMR 2026-27 minimum."}


# ---------------------------------------------------------------------------------------------------------------
# Monte Carlo
# ---------------------------------------------------------------------------------------------------------------
def _sample_parameters(runs: int, seed: int, extra: str = "") -> dict:
    rng = np.random.default_rng(seed)
    base = central_parameters()
    ranges = parameter_ranges()
    mats = materials()

    def tri(lo: float, mode: float, hi: float) -> np.ndarray:
        lo, hi = min(lo, mode), max(hi, mode)
        if hi - lo < 1e-12:
            return np.full(runs, float(mode))
        return rng.triangular(lo, mode, hi, runs)

    def scaled(key: str, mode: float) -> np.ndarray:
        lo, hi = ranges[key]["low"], ranges[key]["high"]
        return tri(lo, mode, hi)

    P = dict(base)
    mf = {}
    for m, d in mats.items():
        fv = d["factor"]
        if fv is None:
            continue
        if m == "aluminium":
            share = scaled("aluminium_recycled_share", ranges["aluminium_recycled_share"]["mode"])
            prim = scaled("aluminium_primary", ranges["aluminium_primary"]["mode"])
            sec = factor_component_value("EF-AL-IAI:secondary")[0]
            mf[m] = share * sec + (1 - share) * prim
        else:
            mf[m] = tri(fv.low if fv.low is not None else fv.value, fv.value, fv.high if fv.high is not None else fv.value)
    P["mf"] = mf
    packs = pack_factors()
    u_pack = rng.random(runs)  # one draw for both chemistries (same upstream drivers)
    for chem in ("LFP", "NMC811"):
        p = packs[chem]
        P[f"pack_{chem}"] = _tri_from_u(u_pack, p["low"], p["value"], p["high"])
    P["pack_overhead"] = scaled("car_pack_overhead", base["pack_overhead"])
    P["hev_li_overhead"] = scaled("hev_li_overhead", base["hev_li_overhead"])
    P["nimh"] = scaled("nimh_kgco2e_per_kg", base["nimh"])
    P["assembly"] = base["assembly"] * scaled("assembly_scale", 1.0)
    P["eta"] = scaled("charging_efficiency", base["eta"])
    P["grid"] = base["grid"] * scaled("grid_scale", 1.0)
    P["decarb"] = scaled("decarb_rate", base["decarb"])
    P["solar"] = scaled("solar_kg_per_kwh", base["solar"])
    P["annual_km"] = scaled("annual_km", base["annual_km"])
    P["wtt_oil"] = base["wtt_oil"] * scaled("fuel_wtt_scale", 1.0)
    P["wtt_cng"] = scaled("cng_wtt_gco2e_per_mj", base["wtt_cng"] * 1000.0) / 1000.0
    P["ethanol"] = scaled("ethanol_lc_gco2e_per_mj", base["ethanol"] * 1000.0) / 1000.0
    P["kerb"] = {v.id: tri(v.kerb.low if v.kerb.low is not None else v.kerb.value, v.kerb.value,
                         v.kerb.high if v.kerb.high is not None else v.kerb.value) for v in vehicles()}
    P["rw"] = {v.id: tri(v.rw.low, v.rw.value, v.rw.high) for v in vehicles()}
    # Added cars draw their own kerb mass and consumption from a stream seeded by the run seed and the car's id, so adding
    # or removing a car never shifts the curated cars' draws; shared factors (grid, packs, materials) stay common draws.
    for v in fleet(extra)[len(vehicles()):]:
        r2 = np.random.default_rng([seed, zlib.crc32(v.id.encode())])
        t2 = lambda lo, mode, hi: (np.full(runs, float(mode)) if max(hi, mode) - min(lo, mode) < 1e-12  # noqa: E731
                                   else r2.triangular(min(lo, mode), mode, max(hi, mode), runs))
        P["kerb"][v.id] = t2(v.kerb.low if v.kerb.low is not None else v.kerb.value, v.kerb.value,
                             v.kerb.high if v.kerb.high is not None else v.kerb.value)
        P["rw"][v.id] = t2(v.rw.low, v.rw.value, v.rw.high)
    return P


def _tri_from_u(u: np.ndarray, lo: float, mode: float, hi: float) -> np.ndarray:
    """Inverse CDF of a triangular distribution (lets two quantities share one uniform draw)."""
    if hi - lo < 1e-12:
        return np.full_like(u, mode)
    c = (mode - lo) / (hi - lo)
    return np.where(u < c, lo + np.sqrt(u * (hi - lo) * (mode - lo)), hi - np.sqrt((1 - u) * (hi - lo) * (hi - mode)))


def monte_carlo(grid: str, lifetime_km: float, runs: int = DEFAULT_RUNS, seed: int = DEFAULT_SEED, extra: str = "") -> dict:
    P = _sample_parameters(runs, seed, extra)
    cars = fleet(extra)
    samples = {}
    for v in cars:
        r = evaluate(v, P, grid, lifetime_km)
        samples[v.id] = np.asarray(r["g_per_km"], dtype=float)
    stats = {vid: {"p5": float(np.percentile(s, 5)), "p50": float(np.percentile(s, 50)), "p95": float(np.percentile(s, 95)),
                   "mean": float(s.mean()), "std": float(s.std(ddof=1))} for vid, s in samples.items()}
    pairs = []
    evs = [v for v in cars if v.powertrain == "BEV"]
    others = [v for v in cars if v.powertrain != "BEV"]
    for e in evs:
        for o in others:
            pairs.append({"ev": e.id, "other": o.id, "p_ev_lower": float(np.mean(samples[e.id] < samples[o.id]))})
    return {"runs": runs, "seed": seed, "sampler": "triangular, shared draws across cars", "statistics": stats, "pairs": pairs}


# ---------------------------------------------------------------------------------------------------------------
# public results
# ---------------------------------------------------------------------------------------------------------------
def _f(x: Any) -> float:
    return float(np.asarray(x))


def check_lifetime(lifetime_km: Any) -> float:
    try:
        L = float(lifetime_km)
    except (TypeError, ValueError) as exc:
        raise VehicleModelError("lifetime_km must be a number") from exc
    if not (LIFETIME_MIN <= L <= LIFETIME_MAX) or not math.isfinite(L):
        raise VehicleModelError(f"lifetime_km must be between {LIFETIME_MIN:,} and {LIFETIME_MAX:,}")
    return L


def vehicle_result(v: Vehicle, grid: str, lifetime_km: float, *, detail: bool = False, extra: str = "") -> dict:
    P = central_parameters(extra if v.origin == "USER" else "")
    r = evaluate(v, P, grid, lifetime_km)
    mats = materials()
    L = lifetime_km
    comps = []
    for cid in COMPONENT_ORDER:
        if cid not in r["components"]:
            continue
        c = r["components"][cid]
        tpl = _templates()[c["tpl"]]
        row = {"component": cid, "label": tpl["label"], "group": tpl["group"], "mass_kg": _f(c["mass"]), "kg_co2e": _f(r["component_em"][cid])}
        if detail:
            cm = component_materials(v, cid, c)
            row["materials"] = [{"material": m, "label": mats[m]["label"], "mass_kg": _f(mass),
                                 "kg_co2e": (None if m == "traction_battery" else _f(mass) * P["mf"][m]),
                                 "factor": None if m == "traction_battery" else P["mf"][m]} for m, mass in cm.items()]
        comps.append(row)
    total = _f(r["total"])
    use_parts = {k: _f(x) * 1000.0 for k, x in r["use_parts_km"].items()}
    out = {
        "id": v.id, "name": v.name, "brand": v.brand, "model": v.model, "variant": v.variant, "maker": v.maker,
        "powertrain": v.powertrain, "powertrain_label": POWERTRAIN_LABEL[v.powertrain], "group": v.group, "segment": v.segment,
        "kerb_kg": v.kerb.value, "battery_kwh": v.battery_kwh.value if v.battery_kwh else None, "chemistry": v.chemistry,
        "selection": v.selection, "origin": v.origin, "added": v.added,
        "per_km": {"battery": _f(r["battery"]) / L * 1000.0, "vehicle": (_f(r["production"]) - _f(r["battery"])) / L * 1000.0,
                   "use": _f(r["use"]) / L * 1000.0, "maintenance": _f(r["maintenance"]) / L * 1000.0, "total": total / L * 1000.0},
        "lifetime_kg": {"battery": _f(r["battery"]), "vehicle": _f(r["production"]) - _f(r["battery"]), "assembly": _f(r["assembly"]),
                        "production": _f(r["production"]), "use": _f(r["use"]), "maintenance": _f(r["maintenance"]), "total": total},
        "components": comps,
        "use_detail": {"parts_g_per_km": use_parts, "consumption": consumption(v), "energy_per_km": _energy_per_km(v, P),
                       "energy_unit": FUEL_UNIT[v.powertrain] + "/km"},
        "maintenance_kg": {k: _f(x) for k, x in r["maintenance_parts"].items()},
    }
    eol = end_of_life(v, P)
    out["end_of_life"] = {**eol, "credit_g_per_km": eol["credit_kg"] / L * 1000.0}
    if not detail:
        out["end_of_life"] = {k: out["end_of_life"][k] for k in ("index", "recovered_kg", "lost_kg", "kerb_kg", "credit_kg", "credit_g_per_km", "by_material")}
    return out


def _energy_per_km(v: Vehicle, P: dict) -> float:
    rw = P["rw"][v.id]
    return (1.0 / rw / P["eta"]) if v.powertrain == "BEV" else 1.0 / rw


def consumption(v: Vehicle) -> dict:
    claimed_eff = v.claimed.value / v.battery_kwh.value if v.powertrain == "BEV" else v.claimed.value
    return {"unit": v.rw_unit, "real_world": v.rw.value, "low": v.rw.low, "high": v.rw.high, "claimed": claimed_eff,
            "claimed_raw": v.claimed.value, "claimed_unit": "km" if v.powertrain == "BEV" else v.rw_unit, "cycle": v.claimed_cycle,
            "claimed_to_real": claimed_eff / v.rw.value, "method": v.rw.derivation, "inputs": list(v.rw.inputs),
            "provenance_class": v.rw.provenance_class, "data_status": v.rw.data_status, "note": v.rw.note,
            "source_ids": list(v.rw.source_ids)}


def specs(v: Vehicle) -> list[dict]:
    rows = [("Kerb weight", v.kerb), ("Battery", v.battery_kwh), ("Traction battery mass", v.battery_mass), ("Electric motor", v.motor_kw),
            ("Engine", v.engine_l), ("Engine or system power", v.engine_kw), ("Claimed figure", v.claimed), ("Real-world consumption", v.rw),
            ("Gearbox and driveline", v.gearbox_kg), ("Power control unit", v.pcu_kg), ("Catalyst PGM", v.pgm_g), ("Tyre mass", v.tyre_kg),
            ("Fluids at first fill", v.fluids_kg)]
    return [{"label": label, **val.as_dict()} for label, val in rows if val is not None]


def compare(grid: str = "today", lifetime_km: float = 150_000, runs: int = DEFAULT_RUNS, seed: int = DEFAULT_SEED, extra: str = "") -> dict:
    L = check_lifetime(lifetime_km)
    if grid not in GRIDS:
        raise VehicleModelError(f"grid must be one of {', '.join(GRIDS)}")
    if not (1000 <= int(runs) <= 20000):
        raise VehicleModelError("runs must be between 1,000 and 20,000")
    P = central_parameters(extra)
    cars = fleet(extra)
    rows = [vehicle_result(v, grid, L, extra=extra) for v in cars]
    mc = monte_carlo(grid, L, int(runs), int(seed), extra)
    for row in rows:
        row["uncertainty"] = mc["statistics"][row["id"]]
    kms = np.arange(0, CURVE_MAX_KM + 1, CURVE_STEP_KM, dtype=float)
    curves = {v.id: [[float(k), float(c) / 1000.0] for k, c in zip(kms, cumulative_curve(v, P, grid, L, kms))] for v in cars}
    pairs = []
    by_id = {v.id: v for v in cars}
    for p in mc["pairs"]:
        pairs.append({**p, "breakeven_km": breakeven_km(by_id[p["ev"]], by_id[p["other"]], P, grid, L)})
    return {
        "dataset_version": dataset()["dataset_version"], "statement": dataset()["statement"], "functional_unit": dataset()["functional_unit"],
        "boundary": dataset()["boundary"], "settings": {"grid": grid, "lifetime_km": L, "runs": int(runs), "seed": int(seed),
                                                        "annual_km": P["annual_km"]},
        "grid": grid_detail(grid, L), "vehicles": rows, "curves": {"unit": "t CO2e", "km": [float(k) for k in kms], "series": curves},
        "pairs": pairs, "monte_carlo": {k: mc[k] for k in ("runs", "seed", "sampler")}, "checks": checks(extra),
        "packs": pack_factors(), "assembly": assembly_per_vehicle().as_dict(),
        "real_world_rule": dataset()["real_world_rule"], "peer_ratio": dict(zip(("mean", "min", "max"), peer_ratio())),
    }


def grid_detail(grid: str, lifetime_km: float) -> dict:
    P = central_parameters()
    g = grid_today()
    sc = next(s for s in dataset()["grid_scenarios"] if s["id"] == grid)
    if grid == "today":
        factor = g["factor"]
    elif grid == "decarbonising":
        factor = g["factor"] * mean_decline_factor(P["decarb"], lifetime_km / P["annual_km"])
    else:
        factor = P["solar"]
    sources = list(dict.fromkeys(sc["source_ids"] + (g["source_ids"] if grid != "solar" else [])))
    return {"id": grid, "label": sc["label"], "description": sc["description"], "factor_kg_per_kwh": factor,
            "today_factor_kg_per_kwh": g["factor"], "td_loss": g["td"], "edition": g["edition"], "decline_per_year": P["decarb"],
            "years": lifetime_km / P["annual_km"], "charging_efficiency": P["eta"], "source_ids": sources}


def checks(extra: str = "") -> list[dict]:
    """Plausibility checks shown beside the results (added cars are checked too)."""
    P = central_parameters(extra)
    cars = fleet(extra)
    out = []
    icct = {k: resolve({"source": "SRC-ICCT-ELV-2026", "key": f"hatchback_{k}_pct"}).value for k in ("steel", "aluminium", "plastic", "rubber", "glass", "lead")}
    corridor = {"steel": (55, 80), "aluminium": (3, 15), "plastic": (3, 15), "rubber": (2, 7), "glass": (2, 5), "lead": (0.3, 1.2)}
    sw = next((v for v in vehicles() if v.powertrain == "PETROL"), None)
    if sw:
        eol = end_of_life(sw, P)
        share = {r["material"]: r["share_of_kerb"] * 100 for r in eol["by_material"]}
        model = {"steel": share.get("steel", 0) + share.get("stainless", 0), "aluminium": share.get("aluminium", 0),
                 "plastic": share.get("plastics", 0), "rubber": share.get("rubber", 0), "glass": share.get("glass", 0), "lead": share.get("lead", 0)}
        rows = [{"material": k, "model_pct": model[k], "icct_pct": icct[k], "low": corridor[k][0], "high": corridor[k][1],
                 "ok": corridor[k][0] <= model[k] <= corridor[k][1]} for k in corridor]
        out.append({"id": "CAR-COMPOSITION", "label": f"Material split of the {sw.name} against ICCT's average Indian hatchback",
                    "status": "PASS" if all(r["ok"] for r in rows) else "WARN", "rows": rows, "source_ids": ["SRC-ICCT-ELV-2026"],
                    "note": "The template must give a plausible material split for a petrol hatchback; corridors allow for a newer, better-equipped car."})
    glider_rows = []
    for v in cars:
        comps = component_masses(v, P)
        glider = sum(float(comps[g]["mass"]) for g in GLIDER)
        glider_rows.append({"vehicle": v.id, "glider_share": glider / v.kerb.value, "ok": 0.5 <= glider / v.kerb.value <= 0.9})
    out.append({"id": "CAR-GLIDER", "label": "Body and interior take 50-90% of kerb mass once the powertrain is removed",
                "status": "PASS" if all(r["ok"] for r in glider_rows) else "WARN", "rows": glider_rows, "source_ids": ["SRC-HV-VEHICLE-ASSUMPTIONS"]})
    recon = []
    for v in cars:
        r = vehicle_result(v, "today", 150_000, extra=extra)
        s = r["per_km"]["battery"] + r["per_km"]["vehicle"] + r["per_km"]["use"] + r["per_km"]["maintenance"]
        recon.append({"vehicle": v.id, "ok": abs(s - r["per_km"]["total"]) < 1e-9 * max(1.0, s)})
    out.append({"id": "CAR-RECONCILE", "label": "Phases add up to each car's total", "status": "PASS" if all(r["ok"] for r in recon) else "FAIL",
                "rows": recon, "source_ids": []})
    return out


def list_vehicles(extra: str = "") -> dict:
    ds = dataset()
    return {"dataset_version": ds["dataset_version"], "statement": ds["statement"], "selection": ds["selection"],
            "functional_unit": ds["functional_unit"], "boundary": ds["boundary"], "grid_scenarios": ds["grid_scenarios"],
            "real_world_rule": ds["real_world_rule"],
            "vehicles": [{"id": v.id, "name": v.name, "brand": v.brand, "maker": v.maker, "model": v.model, "variant": v.variant,
                          "powertrain": v.powertrain, "powertrain_label": POWERTRAIN_LABEL[v.powertrain], "group": v.group,
                          "segment": v.segment, "selection": v.selection, "chemistry": v.chemistry, "tyre_size": v.tyre_size,
                          "origin": v.origin, "added": v.added, "specs": specs(v)} for v in fleet(extra)],
            "limits": {"lifetime_km": [LIFETIME_MIN, LIFETIME_MAX], "runs": [1000, 20000], "grids": list(GRIDS)}}


def vehicle_detail(vehicle_id: str, grid: str = "today", lifetime_km: float = 150_000, extra: str = "") -> dict:
    L = check_lifetime(lifetime_km)
    if grid not in GRIDS:
        raise VehicleModelError(f"grid must be one of {', '.join(GRIDS)}")
    v = vehicle(vehicle_id, extra)
    res = vehicle_result(v, grid, L, detail=True, extra=extra)
    mats = materials()
    P = central_parameters(extra)
    used = sorted({m["material"] for c in res["components"] for m in c.get("materials", [])} - {"traction_battery"})
    res["material_factors"] = [{"material": m, "label": mats[m]["label"], **mats[m]["factor"].as_dict(), "recovery": mats[m]["recovery"].value,
                                "recovery_source_ids": list(mats[m]["recovery"].source_ids)} for m in used]
    if v.battery_kwh is not None:
        if v.powertrain == "BEV":
            pk = pack_factors()["NMC811" if (v.chemistry or "").upper().startswith("NMC") else "LFP"]
            res["battery_factor"] = {"basis": "per kWh", **pk, "overhead": P["pack_overhead"], "source_ids": ["SRC-HV-VEHICLE-ASSUMPTIONS"],
                                     "note": "HaritVahan's own pack result (baseline, China cells, Indian pack assembly) applied to the car's pack."}
        elif (v.chemistry or "").upper() == "NIMH":
            res["battery_factor"] = {"basis": "per kg", "value": P["nimh"], "unit": "kgCO2e/kg", "source_ids": ["SRC-HV-VEHICLE-ASSUMPTIONS"],
                                     "note": "Screening assumption for nickel-metal-hydride hybrid packs."}
        else:
            pk = pack_factors()["NMC811"]
            res["battery_factor"] = {"basis": "per kWh", **pk, "overhead": P["hev_li_overhead"], "source_ids": ["SRC-HV-VEHICLE-ASSUMPTIONS"],
                                     "note": "NMC811 pack result scaled up for small, high-power hybrid packs."}
    res["specs"] = specs(v)
    res["assembly"] = assembly_per_vehicle().as_dict()
    res["grid"] = grid_detail(grid, L)
    res["settings"] = {"grid": grid, "lifetime_km": L}
    res["fuel"] = None if v.powertrain == "BEV" else {k: fuels()[k] for k in ("e20_share", "wtt_oil_g_mj", "cng_wtt_g_mj", "ethanol_g_mj", "source_ids")}
    return res


def preview(entry: dict, values: list[dict], grid: str = "today", lifetime_km: float = 150_000, extra: str = "") -> dict:
    """Result for a car that is not saved yet, as if it were added beside the current fleet. Changes nothing."""
    L = check_lifetime(lifetime_km)
    if grid not in GRIDS:
        raise VehicleModelError(f"grid must be one of {', '.join(GRIDS)}")
    data = parse_extra(extra)
    trial = make_extra(data["vehicles"] + [entry], data["values"] + values)
    v = vehicle(entry["vehicle_id"], trial)
    P = central_parameters(trial)
    comps = component_masses(v, P)
    glider = sum(float(comps[g]["mass"]) for g in GLIDER) / v.kerb.value
    row = vehicle_result(v, grid, L, extra=trial)
    others = [vehicle_result(o, grid, L, extra=trial) for o in fleet(trial) if o.id != v.id]
    rank = 1 + sum(1 for o in others if o["per_km"]["total"] < row["per_km"]["total"])
    return {"vehicle": row, "specs": specs(v), "consumption": consumption(v), "glider_share": glider, "glider_ok": 0.5 <= glider <= 0.9,
            "rank": rank, "of": len(others) + 1, "grid": grid_detail(grid, L), "settings": {"grid": grid, "lifetime_km": L},
            "lowest": min(others, key=lambda o: o["per_km"]["total"])["name"] if others else None}


def clear_caches() -> None:
    for fn in (grid_today, pack_factors, materials, fuels, assembly_per_vehicle, peer_ratio, peer_ratio_other, vehicles,
               fleet, central_parameters, _central_parameters):
        fn.cache_clear()


__all__ = ["GRIDS", "VehicleModelError", "VehicleDataError", "compare", "list_vehicles", "vehicle_detail", "vehicles", "vehicle",
           "fleet", "make_extra", "parse_extra", "preview",
           "evaluate", "central_parameters", "end_of_life", "breakeven_km", "cumulative_curve", "monte_carlo", "check_lifetime"]
