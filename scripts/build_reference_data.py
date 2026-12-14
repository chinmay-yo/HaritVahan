#!/usr/bin/env python3
"""Build the HaritVahan reference data (factors, electricity model, benchmarks, case studies).

Every number is pulled from data/reference/sources.json by (source_id, key) so that no value
can enter the inventory without a source-register entry and locator. Derived values record their
transformation. Run:  python scripts/build_reference_data.py   (idempotent; a test checks for drift)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REF = ROOT / "data" / "reference"
SAMPLES = ROOT / "data" / "samples"

SOURCES = {s["source_id"]: s for s in json.loads((REF / "sources.json").read_text())["sources"]}


def sv(source_id: str, key: str) -> float:
    for v in SOURCES[source_id]["values_used"]:
        if v["key"] == key:
            return float(v["value"])
    raise KeyError(f"{source_id}:{key} not in source register")


def r6(x: float) -> float:
    return float(f"{x:.6g}") if abs(x) < 1e-3 else round(x, 6)


def ped(r, c, t, g, tech, notes=None, geo_reason=None):
    d = {"reliability": r, "completeness": c, "temporal": t, "geographical": g, "technological": tech}
    if notes:
        d["notes"] = notes
    if geo_reason:
        d["geographical_override_reason"] = geo_reason
    return d


LOGN_FACTOR = {"kind": "LOGNORMAL_PEDIGREE", "basic_variance": 0.0006}
FIXED = {"kind": "FIXED"}


def comp(cid, label, gas, unit, const=None, mul=None, div=None, one_minus_div=None, weight=None,
         uncertainty=None, provenance=None, sources=None, basis="as reported by source", notes=None):
    value = {"const": 1.0 if const is None else const}
    if mul:
        value["mul"] = mul
    if div:
        value["div"] = div
    if one_minus_div:
        value["one_minus_div"] = one_minus_div
    c = {"component_id": cid, "label": label, "gas": gas, "unit": unit, "value": value,
         "uncertainty": uncertainty or dict(LOGN_FACTOR), "source_ids": sources or [],
         "characterisation_basis": basis}
    if weight:
        c["weight"] = weight
    if provenance:
        c["provenance_class"] = provenance
    if notes:
        c["notes"] = notes
    return c


def factor(fid, name, unit, geo, year, components, pedigree, sources, hint, limitations, material_key=None,
           recycled=False, status="SOURCED", licence=None, notes=None):
    f = {"factor_id": fid, "name": name, "unit": unit, "geography": geo, "reference_year": year,
         "data_status": status, "components": components, "pedigree": pedigree, "source_ids": sources,
         "provenance_hint": hint, "recycled_content_capable": recycled, "limitations": limitations}
    if material_key:
        f["material_key"] = material_key
    if licence:
        f["licence_note"] = licence
    if notes:
        f["notes"] = notes
    return f


# ======================================================================================
# 1. Emission factor library
# ======================================================================================
def build_factors() -> list[dict]:
    ees = "SRC-EES-2025-LFP"
    arx = "SRC-ARXIV-2025-META"
    ees_basis = "ecoinvent 3.9.1-based model; GWP as reported in EES 2025"
    arx_basis = "ecoinvent 3.8, ReCiPe 2016 Midpoint (H) climate change (derived score/amount)"
    F: list[dict] = []
    ped_ees = ped(2, 3, 1, 4, 2, "Peer-reviewed gigafactory model (2025); global/DE background applied to an India-assembled pack.")
    ped_ees_cam = ped(2, 3, 1, 4, 3, "Supplier synthesis route (solid-state vs hydrothermal) unknown → technological score 3.")

    F.append(factor("EF-LFP-CAM", "LFP cathode active material, cradle-to-gate", "kgCO2e/kg", "GLO", 2025,
                    [comp("main", "LFP CAM", "CO2E", "kgCO2e/kg", sv(ees, "cf_lfp_cam"), sources=[ees, "SRC-P3-2025-CAM"], basis=ees_basis,
                          notes="Cross-check: P3 (2025) reports 7.5 kgCO2e/kg.")],
                    ped_ees_cam, [ees, "SRC-P3-2025-CAM"], "GLOBAL_PROXY",
                    "Global supply-chain average; Indian CAM production data not available.", material_key="cam_lfp", licence="CC BY 3.0"))
    F.append(factor("EF-NMC811-CAM", "NMC811 cathode active material, cradle-to-gate", "kgCO2e/kg", "GLO", 2025,
                    [comp("main", "NMC811 CAM", "CO2E", "kgCO2e/kg", sv("SRC-P3-2025-CAM", "nmc811_cam_cf"), sources=["SRC-P3-2025-CAM", "SRC-LLAMAS-OROZCO-2023"],
                          basis="consultancy PCF (method not stated)",
                          notes="Cross-check: Llamas-Orozco et al. (2023) — CAM ≈44% of 77.4 kgCO2e/kWh over ≈1.25 kg/kWh ≈ 27 kgCO2e/kg.")],
                    ped(4, 4, 1, 4, 3, "Secondary report of a consultancy whitepaper; nickel sourcing dominates variance (Peiseler 2024)."),
                    ["SRC-P3-2025-CAM", "SRC-LLAMAS-OROZCO-2023"], "GLOBAL_PROXY",
                    "Secondary value; nickel route (HPAL vs sulfide) not specified.", material_key="cam_nmc811"))
    syn, nat = sv(ees, "cf_synthetic_graphite"), sv(ees, "cf_natural_graphite")
    syn_k, nat_k = sv("SRC-KALLITSIS-2024", "cf_synthetic_graphite"), sv("SRC-KALLITSIS-2024", "cf_natural_graphite")
    F.append(factor("EF-GRAPHITE-BLEND", "Graphite anode active material (synthetic/natural blend)", "kgCO2e/kg", "GLO", 2025,
                    [comp("synthetic", "Synthetic graphite share", "CO2E", "kgCO2e/kg", syn, weight={"param": "graphite_synthetic_share"},
                          uncertainty={"kind": "TRIANGULAR", "low": min(syn, syn_k), "mode": syn, "high": max(syn, syn_k),
                                       "justification": f"Bounded by two independent sources: Kallitsis et al. 2024 (citing Surovtseva) {syn_k} and EES 2025 {syn}; mode at the BoM source.",
                                       "source_ids": [ees, "SRC-KALLITSIS-2024"]},
                          sources=[ees, "SRC-KALLITSIS-2024"], basis=ees_basis),
                     comp("natural", "Natural graphite share", "CO2E", "kgCO2e/kg", nat, weight={"complement_of": "graphite_synthetic_share"},
                          uncertainty={"kind": "TRIANGULAR", "low": min(nat, nat_k), "mode": nat, "high": max(nat, nat_k),
                                       "justification": f"Bounded by EES 2025 {nat} and Kallitsis et al. 2024 (citing Engels) {nat_k}; mode at the BoM source.",
                                       "source_ids": [ees, "SRC-KALLITSIS-2024"]},
                          sources=[ees, "SRC-KALLITSIS-2024"], basis=ees_basis)],
                    ped(2, 3, 1, 4, 3, "Blend ratio is a sourcing choice (scenario parameter); synthetic graphite is coal/electricity intensive."),
                    [ees, "SRC-KALLITSIS-2024"], "GLOBAL_PROXY", "Anode supply is predominantly Chinese; no Indian anode-grade graphite data.",
                    material_key="graphite"))
    for fid, key, name in (("EF-PVDF", "cf_pvdf", "PVDF binder"), ("EF-CMC", "cf_cmc", "CMC binder"), ("EF-SBR", "cf_sbr", "SBR binder")):
        F.append(factor(fid, f"{name}, cradle-to-gate", "kgCO2e/kg", "GLO", 2025,
                        [comp("main", name, "CO2E", "kgCO2e/kg", sv(ees, key), sources=[ees], basis=ees_basis)],
                        ped_ees, [ees], "GLOBAL_PROXY", "Global chemical datasets.", material_key=fid.lower().replace("ef-", ""), licence="CC BY 3.0"))
    ped_arx = ped(4, 3, 2, 4, 2, "Derived as score/amount from a 2025 preprint's ecoinvent 3.8 cell inventory (not peer reviewed).")
    F.append(factor("EF-CU-FOIL", "Copper current-collector foil (market, GLO)", "kgCO2e/kg", "GLO", 2021,
                    [comp("main", "Copper collector foil", "CO2E", "kgCO2e/kg", sv(arx, "copper_collector_foil_cf"), sources=[arx], basis=arx_basis)],
                    ped_arx, [arx], "GLOBAL_PROXY", "Includes foil fabrication; derived value.", material_key="copper_foil"))
    F.append(factor("EF-AL-FOIL", "Aluminium current-collector foil (market, GLO)", "kgCO2e/kg", "GLO", 2021,
                    [comp("main", "Aluminium collector foil", "CO2E", "kgCO2e/kg", sv(arx, "aluminium_collector_foil_cf"), sources=[arx], basis=arx_basis)],
                    ped_arx, [arx], "GLOBAL_PROXY", "Derived value; battery-grade foil assumed primary aluminium.", material_key="aluminium_foil"))
    F.append(factor("EF-ELECTROLYTE", "Electrolyte, LiPF6 in carbonate solvents (market, GLO)", "kgCO2e/kg", "GLO", 2021,
                    [comp("main", "Electrolyte", "CO2E", "kgCO2e/kg", sv(arx, "electrolyte_cf"), sources=[arx, "SRC-IVL-C243-2017"], basis=arx_basis,
                          notes="Context: IVL C243 reports electrolyte contributions of 2.1–3.9 kgCO2e/kWh in older literature.")],
                    ped_arx, [arx, "SRC-IVL-C243-2017"], "GLOBAL_PROXY", "Derived value.", material_key="electrolyte"))
    sep_mass = sv(ees, "bom_separator_g") / sv(ees, "cell_energy_wh")  # kg per kWh (g/Wh == kg/kWh)
    lo, hi = sv("SRC-IVL-C243-2017", "separator_contribution_low") / sep_mass, sv("SRC-IVL-C243-2017", "separator_contribution_high") / sep_mass
    F.append(factor("EF-SEPARATOR", "Separator, polyolefin (range-anchored proxy)", "kgCO2e/kg", "GLO", 2017,
                    [comp("main", "Separator", "CO2E", "kgCO2e/kg", r6((lo + hi) / 2),
                          uncertainty={"kind": "UNIFORM", "low": r6(lo), "high": r6(hi),
                                       "justification": "IVL C243 literature range of separator contributions (0.4–2.2 kgCO2e/kWh) normalised by this inventory's separator mass "
                                                        f"({sep_mass:.6f} kg/kWh, EES 2025 Table 3); base = midpoint. No per-kg separator factor was available in open sources.",
                                       "source_ids": ["SRC-IVL-C243-2017", ees]},
                          sources=["SRC-IVL-C243-2017", ees], basis="mixed literature (IVL review)")],
                    ped(4, 4, 4, 4, 3, "Range derived from a 2017 literature review; replace with a per-kg separator dataset."),
                    ["SRC-IVL-C243-2017", ees], "GLOBAL_PROXY", "Derived range — low reliability; first target for better data.",
                    material_key="separator"))
    sec_al = sv("SRC-IVL-C243-2017", "aluminium_secondary_cf")
    sec_al_comp = lambda: comp("secondary", "Secondary (recycled) aluminium share", "CO2E", "kgCO2e/kg", sec_al,  # noqa: E731
                               weight={"param": "recycled_al_share"}, sources=["SRC-IVL-C243-2017"], basis="literature (IVL C243)",
                               uncertainty={"kind": "LOGNORMAL_PEDIGREE", "basic_variance": 0.0006})
    F.append(factor("EF-AL-HOUSING", "Aluminium, cell housing (primary/recycled mix)", "kgCO2e/kg", "GLO", 2025,
                    [comp("primary", "Primary aluminium share", "CO2E", "kgCO2e/kg", sv(ees, "cf_housing_aluminium"),
                          weight={"complement_of": "recycled_al_share"}, sources=[ees], basis=ees_basis), sec_al_comp()],
                    ped_ees, [ees, "SRC-IVL-C243-2017"], "GLOBAL_PROXY", "Recycled share is a scenario parameter (default 0).",
                    material_key="aluminium", recycled=True))
    F.append(factor("EF-AL-IAI", "Aluminium, primary global average (primary/recycled mix)", "kgCO2e/kg", "GLO", 2023,
                    [comp("primary", "Primary aluminium share (IAI 2023)", "CO2E", "kgCO2e/kg", sv("SRC-IAI-2023", "primary_aluminium_global_2023"),
                          weight={"complement_of": "recycled_al_share"}, sources=["SRC-IAI-2023"], basis="IAI cradle-to-gate (GHG, as reported)",
                          notes="Indian smelters are coal-powered; IAI indicates ~30 tCO2e/t for coal-based smelting (upper context)."),
                     sec_al_comp()],
                    ped(2, 2, 1, 4, 3, "Ingot value applied to foil/casing/extrusions (semi-fabrication excluded)."),
                    ["SRC-IAI-2023", "SRC-IVL-C243-2017"], "GLOBAL_PROXY", "Semi-fabrication excluded; global average.", material_key="aluminium", recycled=True))
    F.append(factor("EF-STEEL", "Steel, low-alloyed (primary/recycled mix)", "kgCO2e/kg", "GLO", 2024,
                    [comp("primary", "Steel, global average GHG (worldsteel 2024)", "CO2E", "kgCO2e/kg", sv("SRC-WORLDSTEEL-2025", "ghg_intensity_crude_steel_2024"),
                          weight={"complement_of": "recycled_steel_share"}, sources=["SRC-WORLDSTEEL-2025"], basis="worldsteel scope 1-3 GHG (as reported)"),
                     comp("secondary", "Scrap-EAF steel share (CO2 only)", "CO2", "kgCO2/kg", sv("SRC-WORLDSTEEL-2025", "co2_scrap_eaf_2024"),
                          weight={"param": "recycled_steel_share"}, sources=["SRC-WORLDSTEEL-2025"], basis="worldsteel CO2 by route")],
                    ped(2, 2, 1, 4, 3, "Crude steel average applied to sheet parts (rolling/forming excluded)."),
                    ["SRC-WORLDSTEEL-2025"], "GLOBAL_PROXY", "Crude-steel basis; forming excluded.", material_key="steel", recycled=True))
    F.append(factor("EF-STAINLESS", "Stainless steel, global average", "kgCO2e/kg", "GLO", 2023,
                    [comp("main", "Stainless steel", "CO2E", "kgCO2e/kg", sv("SRC-OUTOKUMPU-2023-SS", "stainless_global_average_2023"),
                          sources=["SRC-OUTOKUMPU-2023-SS"], basis="industry statement (basis not stated)")],
                    ped(4, 4, 1, 4, 3, "Secondary statement of a global average."),
                    ["SRC-OUTOKUMPU-2023-SS"], "GLOBAL_PROXY", "Secondary value.", material_key="stainless_steel"))
    F.append(factor("EF-BMS", "Battery management system electronics", "kgCO2e/kg", "GLO", 2022,
                    [comp("main", "BMS electronics (GREET)", "CO2E", "kgCO2e/kg", sv("SRC-LLAMAS-OROZCO-2023", "bms_cf"),
                          sources=["SRC-LLAMAS-OROZCO-2023"], basis="GREET-based (as reported)")],
                    ped(2, 3, 2, 4, 3, "Automotive BMS data applied to e-2W/3W electronics."),
                    ["SRC-LLAMAS-OROZCO-2023"], "GLOBAL_PROXY", "Automotive BMS proxy.", material_key="electronics"))
    F.append(factor("EF-COPPER-CATHODE", "Copper cathode, global average", "kgCO2e/kg", "GLO", 2019,
                    [comp("main", "Copper cathode (ICA 2023 profile)", "CO2E", "kgCO2e/kg", sv("SRC-ICA-2023", "copper_cathode_gwp") / 1000.0,
                          sources=["SRC-ICA-2023"], basis="IPCC 2001 GWP100 (EF 3.0 method)", notes="Converted 3,965 kgCO2e/t → 3.965 kgCO2e/kg.")],
                    ped(2, 2, 3, 4, 3, "Cathode used for wire/busbars (drawing excluded)."),
                    ["SRC-ICA-2023"], "GLOBAL_PROXY", "Fabrication excluded; IPCC 2001 GWP basis.", material_key="copper"))
    F.append(factor("EF-SEA-CONTAINER", "Sea freight, container ship (GLEC v3.1 'Other Global', WTW) per tonne-km", "kgCO2e/tkm", "GLO", 2024,
                    [comp("main", "Container ship WTW ÷ cargo load", "CO2E", "kgCO2e/tkm", sv("SRC-GLEC-V31-2024", "container_other_global_wtw"),
                          div=["container_load_t_per_teu"], sources=["SRC-GLEC-V31-2024", "SRC-HV-ASSUMPTIONS"], basis="AR6 GWP100 (GLEC v3.1)",
                          notes="0.0883 kgCO2e/TEU-km ÷ cargo load (t/TEU, assumption A6) = kgCO2e/tkm. TEU-km is never unit-converted to tkm without this explicit parameter.")],
                    ped(2, 2, 1, 4, 3, "Default trade-lane value; cargo load is an assumption."),
                    ["SRC-GLEC-V31-2024"], "GLOBAL_PROXY", "Default value, not carrier-specific.", material_key="sea_freight"))
    F.append(factor("EF-ROAD-HDV-IN", "Road freight, Indian heavy-duty diesel truck (>12 t) per tonne-km", "kgCO2/tkm", "IN", 2015,
                    [comp("main", "India HDV per-km factor ÷ payload", "CO2", "kgCO2/tkm", sv("SRC-INDIAGHGP-2015-ROAD", "hdv_over_12t"),
                          div=["road_payload_t"], provenance="INDIAN_PRIMARY", sources=["SRC-INDIAGHGP-2015-ROAD", "SRC-HV-ASSUMPTIONS"],
                          basis="CO2 only, tank-to-wheel",
                          notes="0.7375 kgCO2/vehicle-km ÷ average payload (t, assumption A5). WTT and CH4/N2O omitted (flagged).")],
                    ped(2, 3, 4, 1, 2, "India-specific programme factor (2015)."),
                    ["SRC-INDIAGHGP-2015-ROAD"], "INDIAN_PRIMARY", "TTW CO2 only; 2015 fleet.", material_key="road_freight"))
    F += build_indian_factors()
    return F


GEI = "SRC-CCTS-GEI-2025"
GEI_SMELTERS = ["01_vedanta_jharsuguda_ii", "02_mahan_singrauli", "03_balco_korba", "04_aditya_sambalpur", "05_vedanta_jharsuguda_i",
                "06_nalco_angul", "07_hindalco_hirakud", "08_hindalco_renukoot"]
GEI_REFINERIES = ["09_hindalco_belagavi", "10_utkal_rayagada", "11_vedanta_lanjigarh", "12_nalco_damanjodi", "13_hindalco_muri"]


def gei_weighted(prefix: str, keys: list[str]) -> tuple[float, float, float, float]:
    """Production-weighted CCTS intensity: Σ(output × GEI) ÷ Σ output, with the plant range and total output."""
    outs = [sv(GEI, f"{prefix}_{k}_output_t") for k in keys]
    geis = [sv(GEI, f"{prefix}_{k}_gei") for k in keys]
    return sum(o * g for o, g in zip(outs, geis)) / sum(outs), min(geis), max(geis), sum(outs)


def lfp_cam_stoichiometry() -> dict:
    """CAM mass per kWh pack in Verma et al. (2026), derived from their precursor inputs (Table 2) and IUPAC atomic weights."""
    iu, vm = "SRC-IUPAC-2021-ATOMIC", "SRC-VERMA-2026-MINERALS"
    a = {k: sv(iu, k) for k in ("li", "fe", "p", "o", "c", "n", "h")}
    m_lfp = a["li"] + a["fe"] + a["p"] + 4 * a["o"]
    m_fe2o3 = 2 * a["fe"] + 3 * a["o"]
    m_li2co3 = 2 * a["li"] + a["c"] + 3 * a["o"]
    m_dap = 2 * a["n"] + 9 * a["h"] + a["p"] + 4 * a["o"]
    return {"m_lfp": m_lfp,
            "cam_fe": sv(vm, "lfp_fe2o3_kg_per_kwh_pack") * 2 * m_lfp / m_fe2o3,
            "cam_li": sv(vm, "lfp_li2co3_kg_per_kwh_pack") * 2 * m_lfp / m_li2co3,
            "cam_p": sv(vm, "lfp_dap_kg_per_kwh_pack") * m_lfp / m_dap}


def build_indian_factors() -> list[dict]:
    """Indian emission factors added in register v1.2.0: national steel, an Indian stainless producer, all CCTS-notified
    aluminium smelters and refineries, and an India-specific LFP cathode study."""
    F: list[dict] = []
    mos, ws = "SRC-MOS-STEEL-2024", "SRC-WORLDSTEEL-2025"
    F.append(factor("EF-STEEL-IN", "Steel, India national average (primary/recycled mix)", "kgCO2e/kg", "IN", 2024,
                    [comp("primary", "Steel, India average CO2 intensity FY 2023-24 (Ministry of Steel)", "CO2", "kgCO2/kg", sv(mos, "india_steel_tco2_per_tcs_2023_24"),
                          weight={"complement_of": "recycled_steel_share"}, provenance="INDIAN_PRIMARY", sources=[mos], basis="CO2 only, crude-steel basis (as reported)",
                          notes=f"{sv(mos, 'india_steel_tco2_per_tcs_2023_24')} tCO2 per t crude steel = kgCO2/kg; national average across BF-BOF, DRI and scrap routes "
                                f"(worldsteel global average incl. upstream: {sv(ws, 'ghg_intensity_crude_steel_2024')})."),
                     comp("secondary", "Scrap-EAF steel share (CO2 only, worldsteel global route value)", "CO2", "kgCO2/kg", sv(ws, "co2_scrap_eaf_2024"),
                          weight={"param": "recycled_steel_share"}, provenance="GLOBAL_PROXY", sources=[ws], basis="worldsteel CO2 by route")],
                    ped(2, 3, 1, 1, 3, "Official Indian national average applied to sheet-steel pack parts (rolling and forming excluded)."),
                    [mos, ws], "INDIAN_PRIMARY", "CO2 only; crude-steel basis; upstream mining and coal-mine methane not stated; forming excluded.",
                    material_key="steel", recycled=True))

    jsl, outo = "SRC-JSL-ESG-FY25", "SRC-OUTOKUMPU-2023-SS"
    i12 = sv(jsl, "jsl_s12_intensity_fy25")
    prod_t = (sv(jsl, "jsl_scope1_fy25") + sv(jsl, "jsl_scope2_location_fy25")) / i12
    upstream = sv(jsl, "jsl_scope3_upstream_fy25") / prod_t
    ss_in = r6(i12 + upstream)
    ss_glo = sv(outo, "stainless_global_average_2023")
    F.append(factor("EF-STAINLESS-IN", "Stainless steel, Indian producer (Jindal Stainless, FY 2024-25)", "kgCO2e/kg", "IN", 2025,
                    [comp("main", "Stainless steel: Scope 1 + Scope 2 (location-based) + upstream Scope 3 per t crude steel", "CO2E", "kgCO2e/kg", ss_in,
                          uncertainty={"kind": "TRIANGULAR", "low": i12, "mode": ss_in, "high": ss_glo,
                                       "justification": f"Low: Scope 1 + 2 only ({i12}); mode: plus upstream Scope 3 ({ss_in}); high: the global average {ss_glo} (Outokumpu), "
                                                        "a nickel-intensive 300-series route that this producer's scrap-heavy mix may understate.",
                                       "source_ids": [jsl, outo]},
                          provenance="INDIAN_PRIMARY", sources=[jsl], basis="corporate GHG inventory, GHG Protocol scopes (as reported)",
                          notes=f"Implied production {prod_t:,.0f} t = (Scope 1 + Scope 2) ÷ {i12} tCO2e/t; upstream Scope 3 "
                                f"{sv(jsl, 'jsl_scope3_upstream_fy25'):,.0f} tCO2e ÷ production = {upstream:.3f} t/t. Cross-check: total Scope 3 ÷ production = "
                                f"{sv(jsl, 'jsl_scope3_total_fy25') / prod_t:.2f} against the reported {sv(jsl, 'jsl_scope3_intensity_fy25')}. "
                                f"Scrap share {sv(jsl, 'jsl_scrap_share_fy25')}%.")],
                    ped(2, 4, 1, 1, 3, "Producer-specific assured inventory; Scope 3 categories not itemised; applied to generic stainless parts."),
                    [jsl, outo], "INDIAN_PRIMARY", "Producer-specific; upstream Scope 3 categories not itemised; scrap-heavy product mix may understate 300-series parts.",
                    material_key="stainless_steel"))

    nal = "SRC-NALCO-ES-2024"
    sm, sm_lo, sm_hi, sm_out = gei_weighted("smelter", GEI_SMELTERS)
    rf, rf_lo, rf_hi, rf_out = gei_weighted("refinery", GEI_REFINERIES)
    ratio = sv(nal, "alumina_kg_per_t_al_fy2023_24") / 1000.0
    ratio_hi = sv(nal, "alumina_kg_per_t_al_fy2022_23") / 1000.0
    F.append(factor("EF-AL-IN", "Aluminium, Indian primary (CCTS 2023-24 baselines: smelting + alumina refining; primary/recycled mix)", "kgCO2e/kg", "IN", 2024,
                    [comp("smelting", f"Smelting incl. captive power: production-weighted mean of the {len(GEI_SMELTERS)} CCTS-notified smelters", "CO2E", "kgCO2e/kg", r6(sm),
                          weight={"complement_of": "recycled_al_share"}, provenance="INDIAN_PRIMARY", sources=[GEI],
                          basis="CCTS GHG emission intensity, tCO2e per t equivalent product (as notified)",
                          uncertainty={"kind": "TRIANGULAR", "low": sm_lo, "mode": r6(sm), "high": sm_hi,
                                       "justification": "Supplier unknown: range of the eight notified smelters (FY 2023-24 baselines); mode at the production-weighted mean.",
                                       "source_ids": [GEI]},
                          notes=f"Σ(output × intensity) ÷ Σ output over {sm_out:,.0f} t (FY 2023-24)."),
                     comp("refining", f"Alumina refining: production-weighted mean of the {len(GEI_REFINERIES)} CCTS refineries × alumina per t metal (NALCO)", "CO2E", "kgCO2e/kg",
                          r6(rf * ratio), weight={"complement_of": "recycled_al_share"}, provenance="INDIAN_PRIMARY", sources=[GEI, nal],
                          basis="CCTS GHG emission intensity × specific alumina consumption",
                          uncertainty={"kind": "TRIANGULAR", "low": r6(rf_lo * ratio), "mode": r6(rf * ratio), "high": r6(rf_hi * ratio_hi),
                                       "justification": "Refinery unknown: lowest notified refinery at the FY 2023-24 alumina ratio to the highest at the FY 2022-23 ratio.",
                                       "source_ids": [GEI, nal]},
                          notes=f"{rf:.4f} tCO2e per t alumina (Σ over {rf_out:,.0f} t) × {ratio:.4f} t alumina per t aluminium (NALCO Angul, FY 2023-24)."),
                     comp("secondary", "Secondary (recycled) aluminium share", "CO2E", "kgCO2e/kg", sv("SRC-IVL-C243-2017", "aluminium_secondary_cf"),
                          weight={"param": "recycled_al_share"}, provenance="GLOBAL_PROXY", sources=["SRC-IVL-C243-2017"], basis="literature (IVL C243)")],
                    ped(1, 3, 1, 1, 2, "Notified plant-level baselines for every Indian primary producer; gate-to-gate (raw-material supply chains and mining excluded)."),
                    [GEI, nal, "SRC-IVL-C243-2017"], "INDIAN_PRIMARY",
                    "Lower bound for cradle-to-gate: bauxite mining and the coke, pitch, AlF3, caustic soda and fuel supply chains are outside the CCTS boundary; "
                    "semi-fabrication (foil rolling, can forming) is excluded.", material_key="aluminium", recycled=True))

    vm = "SRC-VERMA-2026-MINERALS"
    st = lfp_cam_stoichiometry()
    gwp = sv(vm, "lfp_cam_gwp_per_kwh_pack")
    cam_in = r6(gwp / st["cam_fe"])
    F.append(factor("EF-LFP-CAM-IN", "LFP cathode active material made in India (Indian grid, imported precursors)", "kgCO2e/kg", "IN", 2025,
                    [comp("main", "LFP cathode material, India-specific LCA (Verma et al. 2026) per kg via iron-limited stoichiometry", "CO2E", "kgCO2e/kg", cam_in,
                          provenance="INDIAN_ADAPTED", sources=[vm, "SRC-IUPAC-2021-ATOMIC"], basis="ReCiPe Midpoint climate change, GREET-based LCI (as reported)",
                          notes=f"{gwp} kgCO2e per kWh pack ÷ {st['cam_fe']:.4f} kg CAM per kWh pack ({sv(vm, 'lfp_fe2o3_kg_per_kwh_pack')} kg Fe2O3 × 2·M(LiFePO4)/M(Fe2O3)). "
                                f"Li2CO3- and DAP-based masses ({st['cam_li']:.3f} and {st['cam_p']:.3f} kg) would give {gwp / st['cam_li']:.2f} and {gwp / st['cam_p']:.2f}. "
                                f"The study's process energy: {sv(vm, 'lfp_cam_electricity_mj_per_kwh_pack')} MJ electricity (Indian grid) and "
                                f"{sv(vm, 'lfp_cam_natural_gas_mj_per_kwh_pack')} MJ natural gas per kWh pack. Static: it does not follow the scenario's CEA edition. "
                                f"Context: the same study reports {sv(vm, 'lfp_pack_gwp_india')} kgCO2e/kWh for an LFP pack made in India.")],
                    ped(2, 3, 1, 2, 3, "Peer-reviewed India-specific study; GREET background with the Indian grid; synthesis route generic."),
                    [vm, "SRC-IUPAC-2021-ATOMIC"], "INDIAN_ADAPTED",
                    "Global (GREET) inventory adapted to India by the study authors (Indian grid); figure-read value; ReCiPe characterisation.",
                    material_key="cam_lfp", licence="CC BY"))
    return F


# ======================================================================================
# 2. Electricity model reference
# ======================================================================================
def build_electricity() -> dict:
    td_low = sv("SRC-MOP-TD-2024", "td_loss_fy2023_24") / 100
    td_base = sv("SRC-RBI-TD-2025", "all_india_td_loss_2022_23") / 100
    td_high = sv("SRC-RBI-TD-2025", "all_india_td_loss_2021_22") / 100
    uplift = (sv("SRC-IPCC-AR5-WG3-A3", "coal_pc_lifecycle_median") - sv("SRC-IPCC-AR5-WG3-A3", "coal_pc_direct_median")) / sv("SRC-IPCC-AR5-WG3-A3", "coal_pc_direct_median")
    cea_ped = ped(1, 1, 1, 2, 1, "Official national weighted average; plant-level representativeness limited (national average applied to a site).")
    return {
        "model_version": "1.0.0",
        "description": "Delivered-electricity model for India (CEA generation-side CO2 + documented corrections) and comparison grids.",
        "loss_formula": "EF_delivered = EF_generation / (1 − L), with L = T&D losses as a fraction of energy available (CEA denominator convention).",
        "india": {
            "cea_editions": [
                {"edition_id": "CEA_V22_FY2025_26", "label": "CEA v22.0 — FY 2025-26 (base)", "role": "BASE", "fy": "2025-26",
                 "value": sv("SRC-CEA-V22", "weighted_average_fy2025_26"), "unit": "tCO2/MWh", "source_id": "SRC-CEA-V22", "selectable": True},
                {"edition_id": "CEA_V21_FY2024_25", "label": "CEA v21.0 — FY 2024-25 (temporal sensitivity)", "role": "TEMPORAL_SENSITIVITY", "fy": "2024-25",
                 "value": sv("SRC-CEA-V21", "weighted_average_fy2024_25"), "unit": "tCO2/MWh", "source_id": "SRC-CEA-V21", "selectable": True},
                {"edition_id": "CEA_V20_FY2023_24", "label": "CEA v20.0 — FY 2023-24 (temporal sensitivity)", "role": "TEMPORAL_SENSITIVITY", "fy": "2023-24",
                 "value": sv("SRC-CEA-V20", "weighted_average_fy2023_24"), "unit": "tCO2/MWh", "source_id": "SRC-CEA-V20", "selectable": True},
                {"edition_id": "CEA_CONSERVATIVE_EXCL_RE", "label": "Conservative — weighted average excluding renewables (UNVERIFIED)", "role": "CONSERVATIVE",
                 "fy": "2024-25", "value": None, "unit": "tCO2/MWh", "source_id": None, "selectable": False,
                 "blocked_reason": "The abstract quotes ≈0.83 from a third-party tabulation of v21.0. It is not shipped as an official factor until verified in the CEA workbook (agents.md §2.3)."},
                {"edition_id": "USER_LOW_CARBON_SITE", "label": "User-defined low-carbon site supply (assumption)", "role": "USER_ASSUMPTION", "fy": None,
                 "value": None, "unit": "kgCO2e/kWh", "source_id": "SRC-HV-ASSUMPTIONS", "selectable": True, "requires_justification": True},
            ],
            "historical_series": [
                {"fy": "2013-14", "value": sv("SRC-CEA-V22", "weighted_average_fy2013_14_restated"), "edition": "v22.0 restated", "source_id": "SRC-CEA-V22"},
                {"fy": "2023-24", "value": sv("SRC-CEA-V20", "weighted_average_fy2023_24"), "edition": "v20.0", "source_id": "SRC-CEA-V20"},
                {"fy": "2024-25", "value": sv("SRC-CEA-V21", "weighted_average_fy2024_25"), "edition": "v21.0", "source_id": "SRC-CEA-V21"},
                {"fy": "2025-26", "value": sv("SRC-CEA-V22", "weighted_average_fy2025_26"), "edition": "v22.0", "source_id": "SRC-CEA-V22"},
            ],
            "cea_pedigree": cea_ped,
            "td_loss_options": [
                {"option_id": "ALL_INDIA_TD_2022_23", "label": f"All-India T&D losses FY 2022-23 — {td_base*100:.1f}% (CEA via RBI)", "value": td_base,
                 "unit": "fraction", "source_ids": ["SRC-RBI-TD-2025", "SRC-MOP-TD-2024"], "default": True,
                 "uncertainty": {"kind": "TRIANGULAR", "low": td_low, "mode": td_base, "high": td_high,
                                 "justification": f"Three documented all-India values: FY2023-24 {td_low*100:.2f}% (MoP), FY2022-23 {td_base*100:.1f}% and FY2021-22 {td_high*100:.1f}% (CEA via RBI).",
                                 "source_ids": ["SRC-MOP-TD-2024", "SRC-RBI-TD-2025"]},
                 "note": "Includes commercial (non-technical) losses — conservative for an HV-connected factory."},
                {"option_id": "HV_TRANSMISSION_ONLY_2023_24", "label": f"Transmission losses only (HV-connected plant) FY 2023-24 — {sv('SRC-MOP-TD-2024', 'transmission_loss_fy2023_24'):.2f}%",
                 "value": sv("SRC-MOP-TD-2024", "transmission_loss_fy2023_24") / 100, "unit": "fraction", "source_ids": ["SRC-MOP-TD-2024"], "default": False,
                 "uncertainty": {"kind": "FIXED"}, "note": "Secondary report of MoP data; sensitivity for plants connected at transmission voltage."},
                {"option_id": "NONE_GENERATION_BASIS", "label": "No delivery adjustment (generation basis — incomplete)", "value": 0.0, "unit": "fraction",
                 "source_ids": [], "default": False, "uncertainty": {"kind": "FIXED"}, "flag": "INCOMPLETE_ACCOUNTING",
                 "note": "Shown only to demonstrate the size of the correction; flagged in validation."},
            ],
            "non_co2": {
                "method": "IPCC 2006 Tier-1 ratio: CH4 and N2O per unit CO2 for coal combustion in energy industries, characterised with AR6 GWP100.",
                "source_ids": ["SRC-IPCC-2006-V2", "SRC-IPCC-AR6-WG1-CH7"],
                "provenance_class": "INDIAN_ADAPTED",
            },
            "upstream": {
                "method": "Fuel-chain and infrastructure uplift = (life-cycle − direct)/direct for pulverised coal (IPCC AR5 WG3 Annex III medians).",
                "uplift_fraction": round(uplift, 6),
                "source_ids": ["SRC-IPCC-AR5-WG3-A3"],
                "provenance_class": "GLOBAL_PROXY",
                "double_counting_rule": "Upstream uplift excludes stack CH4/N2O (part of 'direct'), so it never overlaps the non-CO2 combustion component.",
            },
        },
        "parameters": [
            {"param_id": "ch4_kg_per_tj", "label": "CH4 emission factor, coal combustion (energy industries)", "value": sv("SRC-IPCC-2006-V2", "ch4_coal_energy_industries"),
             "unit": "kgCH4/TJ", "data_status": "SOURCED", "source_ids": ["SRC-IPCC-2006-V2"], "scenario_overridable": False,
             "uncertainty": {"kind": "TRIANGULAR", "low": 0.3, "mode": 1.0, "high": 3.0, "justification": "IPCC 2006 Vol. 2 Table 2.2 default with lower/upper bounds (0.3–3 kg/TJ).", "source_ids": ["SRC-IPCC-2006-V2"]},
             "notes": "kg CH4 per TJ fuel input (stored dimensionless; used only as a ratio to CO2 kg/TJ)."},
            {"param_id": "n2o_kg_per_tj", "label": "N2O emission factor, coal combustion (energy industries)", "value": sv("SRC-IPCC-2006-V2", "n2o_coal_energy_industries"),
             "unit": "kgN2O/TJ", "data_status": "SOURCED", "source_ids": ["SRC-IPCC-2006-V2"], "scenario_overridable": False,
             "uncertainty": {"kind": "TRIANGULAR", "low": 0.5, "mode": 1.5, "high": 5.0, "justification": "IPCC 2006 Vol. 2 Table 2.2 default with lower/upper bounds (0.5–5 kg/TJ).", "source_ids": ["SRC-IPCC-2006-V2"]},
             "notes": "kg N2O per TJ fuel input (ratio use only)."},
            {"param_id": "co2_kg_per_tj_coal", "label": "CO2 emission factor, sub-bituminous coal", "value": sv("SRC-IPCC-2006-V2", "co2_subbituminous_coal"),
             "unit": "kgCO2/TJ", "data_status": "SOURCED", "source_ids": ["SRC-IPCC-2006-V2"], "scenario_overridable": False, "uncertainty": {"kind": "FIXED"},
             "notes": "kg CO2 per TJ (ratio denominator)."},
            {"param_id": "upstream_uplift", "label": "Coal fuel-chain & infrastructure uplift on direct emissions", "value": round(uplift, 6), "unit": "fraction",
             "data_status": "SOURCED", "source_ids": ["SRC-IPCC-AR5-WG3-A3"], "scenario_overridable": False,
             "uncertainty": {"kind": "LOGNORMAL_PEDIGREE", "basic_variance": 0.0006},
             "pedigree": ped(3, 3, 4, 4, 3, "Global literature medians (2014) applied to the Indian coal fleet (mostly surface-mined coal).")},
            {"param_id": "grid_ef_CN", "label": "China national average grid CO2 factor (2022)", "value": sv("SRC-MEE-2022-GRID", "cn_national_average_2022"),
             "unit": "kgCO2/kWh", "data_status": "SOURCED", "source_ids": ["SRC-MEE-2022-GRID"], "scenario_overridable": False,
             "uncertainty": {"kind": "LOGNORMAL_PEDIGREE", "basic_variance": 0.0006},
             "pedigree": ped(1, 1, 2, 2, 1, "Official national average applied to an unspecified Chinese cell plant.", geo_reason="Process located in China by scenario; China data."),
             "notes": "kgCO2/kWh, applied as published (consumption-side accounting factor; no extra T&D gross-up)."},
            {"param_id": "grid_ef_DE_benchmark", "label": "Germany electricity, ecoinvent 3.9.1 (as stated in EES 2025)", "value": sv("SRC-EES-2025-LFP", "ecoinvent_de_electricity_cf"),
             "unit": "kgCO2e/kWh", "data_status": "SOURCED", "source_ids": ["SRC-EES-2025-LFP"], "scenario_overridable": False, "uncertainty": {"kind": "FIXED"},
             "notes": "kgCO2e/kWh life-cycle factor — used only for benchmark reproduction."},
        ],
    }


# ======================================================================================
# 3. Case-study product systems
# ======================================================================================
CORE = ["RAW_MATERIAL_EXTRACTION", "MATERIAL_PROCESSING", "CELL_COMPONENT_MANUFACTURE", "PACK_POWERTRAIN_ASSEMBLY", "INBOUND_LOGISTICS"]
OUT = ["USE_PHASE", "MAINTENANCE", "END_OF_LIFE"]


def proxy(reason, target):
    return {"reason": reason, "future_data_target": target}


def lit_qty(orig_value, orig_unit, canonical_kg, method, pedigree_basic=0.0006):
    return {"mode": "LITERAL", "original_value": orig_value, "original_unit": orig_unit, "conversion_method": method,
            "conversion_factor": canonical_kg / orig_value if orig_value else None,
            "canonical_value": canonical_kg, "canonical_unit": "kg",
            "uncertainty": {"kind": "LOGNORMAL_PEDIGREE", "basic_variance": pedigree_basic}}


def material(eid, name, group, scope, qty, factor_id, sources, pedigree, prov_reason, target, material_key, stage="MATERIAL_PROCESSING",
             excluded=None, notes=None, category="MATERIAL", limitations=None):
    e = {"exchange_id": eid, "process_id": f"PROC-{group.upper()}", "process_name": {
            "cell": "Cell materials (aggregated cradle-to-gate datasets)",
            "pack": "Pack components (aggregated cradle-to-gate datasets)",
            "motor": "Traction motor", "controller": "Motor controller", "charger": "Charger", "dcdc": "DC-DC converter"}.get(group, group),
         "stage": stage, "flow_name": name, "flow_category": category, "scope_level": scope, "component_group": group,
         "material_key": material_key, "quantity": qty, "factor_id": factor_id, "geography": "GLO", "data_geography": "GLO",
         "reference_year": 2025, "source_ids": sources, "retrieved_at": "2026-12-13", "provenance_class": "GLOBAL_PROXY",
         "global_proxy": proxy(prov_reason, target), "pedigree": pedigree, "data_status": "SOURCED"}
    if stage == "MATERIAL_PROCESSING":
        e["aggregates_stages"] = ["RAW_MATERIAL_EXTRACTION"]
    if excluded:
        e["excluded"] = True
        e["exclusion"] = excluded
    if notes:
        e["notes"] = notes
    if limitations:
        e["limitations"] = limitations
    return e


def param(pid, label, value, unit, status, sources, unc, notes=None, overridable=True, pedigree=None, lo=None, hi=None):
    p = {"param_id": pid, "label": label, "value": value, "unit": unit, "data_status": status, "source_ids": sources,
         "uncertainty": unc, "scenario_overridable": overridable}
    if notes:
        p["notes"] = notes
    if pedigree:
        p["pedigree"] = pedigree
    if lo is not None:
        p["min_value"] = lo
    if hi is not None:
        p["max_value"] = hi
    return p


def common_params(cell_mass, pack_comp_mass, cell_energy_param):
    A = "SRC-HV-ASSUMPTIONS"
    return [
        cell_energy_param,
        param("cell_mass_kg_per_kwh", "Cell mass per kWh of cell energy", r6(cell_mass), "kg", "SOURCED", [], FIXED, "Derived from the cell bill of materials (mass basis for freight).", overridable=False),
        param("pack_component_mass_kg_per_kwh", "Pack-component mass shipped per kWh (included components)", r6(pack_comp_mass), "kg", "SOURCED", [], FIXED,
              "Sum of included pack-component masses (mass basis for domestic freight).", overridable=False),
        param("graphite_synthetic_share", "Synthetic share of anode graphite", 0.75, "fraction", "SOURCED", ["SRC-EES-2025-LFP"], FIXED,
              "EES 2025 benchmark blend (75 wt% synthetic / 25 wt% natural). A sourcing choice — changed by scenario, not sampled.", lo=0.0, hi=1.0),
        param("recycled_al_share", "Recycled share of housing/enclosure aluminium", 0.0, "fraction", "ASSUMPTION", [A, "SRC-BWMR-2022"], FIXED,
              "Scenario choice (default 0). BWMR 2022 recycled-content levels (5–20%) are offered as illustrative presets.", lo=0.0, hi=1.0),
        param("recycled_steel_share", "Recycled (scrap-EAF) share of steel", 0.0, "fraction", "ASSUMPTION", [A, "SRC-BWMR-2022"], FIXED,
              "Scenario choice (default 0).", lo=0.0, hi=1.0),
        param("sea_distance_km", "Sea distance, China (Shenzhen/Ningbo) → Chennai", sv(A, "sea_distance_cn_in_km"), "km", "ASSUMPTION", [A],
              {"kind": "UNIFORM", "low": 5500, "high": 7100, "justification": "Assumption A1: origin port uncertain between Shenzhen (≈5,500 km) and Ningbo/Shanghai (≈7,100 km).", "source_ids": [A]}, lo=0.0),
        param("road_port_plant_km", "Road distance, Chennai port → Tamil Nadu EV cluster", sv(A, "road_port_to_plant_km"), "km", "ASSUMPTION", [A],
              {"kind": "UNIFORM", "low": 250, "high": 400, "justification": "Assumption A2: Hosur/Krishnagiri cluster locations.", "source_ids": [A]}, lo=0.0),
        param("road_components_km", "Road distance, domestic pack-component suppliers → pack plant", sv(A, "road_domestic_components_km"), "km", "ASSUMPTION", [A],
              {"kind": "UNIFORM", "low": 200, "high": 1200, "justification": "Assumption A3: supplier locations unknown.", "source_ids": [A]}, lo=0.0),
        param("road_cell_to_pack_km", "Road distance, Indian cell plant → pack plant", sv(A, "road_cell_to_pack_km"), "km", "ASSUMPTION", [A],
              {"kind": "UNIFORM", "low": 30, "high": 300, "justification": "Assumption A4: same-cluster vs inter-state supply.", "source_ids": [A]}, lo=0.0),
        param("road_payload_t", "Average heavy-duty truck payload", sv(A, "road_payload_t"), "t", "ASSUMPTION", [A],
              {"kind": "UNIFORM", "low": 7, "high": 16, "justification": "Assumption A5: partial vs full loads for >16–25 t GVW trucks.", "source_ids": [A]}, lo=0.1),
        param("container_load_t_per_teu", "Average cargo per TEU", sv(A, "container_load_t_per_teu"), "t", "ASSUMPTION", [A],
              {"kind": "UNIFORM", "low": 7, "high": 14, "justification": "Assumption A6: dense battery cargo vs volume-limited loads.", "source_ids": [A]}, lo=0.1),
    ]


def electricity_exchanges(scope_group="cell"):
    deg = "SRC-DEGEN-2023"
    base = {"process_id": "PROC-CELL-MFG", "process_name": "Cell manufacturing (gate-to-gate energy)", "stage": "CELL_COMPONENT_MANUFACTURE",
            "flow_category": "ELECTRICITY", "scope_level": "CELL", "component_group": "cell_manufacturing", "material_key": "electricity",
            "quantity": {"mode": "PARAM", "param": "cell_energy_intensity", "multiplier": 1.0, "canonical_unit": "kWh",
                         "conversion_method": "kWh_prod per kWh_cell × 1 kWh_cell per kWh of pack energy"},
            "reference_year": 2023, "retrieved_at": "2026-12-13", "data_status": "SOURCED",
            "limitations": "Degen et al. report total production energy (electricity + natural gas); modelled entirely as grid electricity following Kallitsis et al. (2024) — an upper bound on coal-heavy grids."}
    cn = dict(base, exchange_id="X13", flow_name="Electricity, cell manufacturing — China grid (imported cells)", factor_id="ELECTRICITY:CN",
              geography="CN", data_geography="CN", source_ids=[deg, "SRC-KALLITSIS-2024", "SRC-MEE-2022-GRID"], provenance_class="GLOBAL_PROXY",
              global_proxy=proxy("Cells are manufactured in China in this scenario; Indian data are not applicable to this process.",
                                 "Supplier-specific metered energy and grid/PPA mix from the cell vendor."),
              pedigree=ped(2, 3, 1, 1, 2, "Energy intensity from a peer-reviewed factory model; China grid data for a China process.",
                           geo_reason="Process located in China by scenario definition; electricity data are Chinese (MEE)."),
              active_when={"cell_origin": "IMPORTED_CHINA"})
    inn = dict(base, exchange_id="X14", flow_name="Electricity, cell manufacturing — India grid (domestic cells)", factor_id="ELECTRICITY:IN",
               geography="IN-TN", data_geography="IN", source_ids=[deg, "SRC-KALLITSIS-2024", "SRC-CEA-V22", "SRC-RBI-TD-2025"], provenance_class="INDIAN_ADAPTED",
               adaptation={"method": "Replace grid electricity in the included manufacturing step with the CEA-based delivered factor (generation-side CO2 ÷ (1 − T&D loss) + IPCC non-CO2 + AR5 upstream uplift).",
                           "parameters": {"energy_intensity_source": deg, "grid": "CEA weighted average (edition per scenario)", "td_loss": "per scenario"},
                           "equation": "A × [EF_gen/(1−L) × (1 + r_CH4·GWP_CH4 + r_N2O·GWP_N2O + u)]",
                           "references": ["SRC-CEA-V22", "SRC-RBI-TD-2025", "SRC-IPCC-2006-V2", "SRC-IPCC-AR5-WG3-A3"],
                           "original_value_note": "Global energy-intensity value (Degen 2023) retained; only the electricity factor is Indian."},
               pedigree=ped(2, 3, 1, 2, 2, "Global energy intensity combined with Indian national grid data."),
               active_when={"cell_origin": "DOMESTIC_INDIA"})
    return [cn, inn]


def pack_assembly_exchange():
    return {"exchange_id": "X20", "process_id": "PROC-PACK-ASSY", "process_name": "Pack assembly (India)", "stage": "PACK_POWERTRAIN_ASSEMBLY",
            "flow_name": "Electricity, pack assembly (India)", "flow_category": "ELECTRICITY", "scope_level": "PACK", "component_group": "pack_assembly",
            "material_key": "electricity", "quantity": {"mode": "UNRESOLVED", "canonical_unit": "kWh"}, "factor_id": "ELECTRICITY:IN",
            "geography": "IN-TN", "data_geography": "IN", "reference_year": 2026, "source_ids": [], "provenance_class": "INDIAN_ADAPTED",
            "data_status": "UNRESOLVED", "retrieved_at": "2026-12-13",
            "limitations": "No traceable open value for e-2W/3W pack-assembly energy was found. Excluded from totals with an explicit warning (never treated as zero). "
                           "First data target: metered assembly-line energy from an Indian pack assembler (via ICAT/industry partners)."}


def freight_exchanges(localisable: bool = False):
    """Inbound freight legs. With ``localisable`` (LFP case), the imported-material legs for domestic cells apply only while
    cell materials are imported, and three extra legs carry the India-localised pathway (ADR-0016)."""
    A = "SRC-HV-ASSUMPTIONS"
    sea = "SRC-GLEC-V31-2024"
    road = "SRC-INDIAGHGP-2015-ROAD"
    road_adapt = lambda: {"method": "India GHG Program HDV per-vehicle-km factor divided by an assumed average payload (t).",  # noqa: E731
                          "parameters": {"payload_param": "road_payload_t"}, "equation": "EF_tkm = 0.7375 kgCO2/vkm ÷ payload_t",
                          "references": [road, A]}

    def leg(eid, name, mass_param, dist_param, factor_id, prov, active, pedig, sources, extra):
        e = {"exchange_id": eid, "process_id": "PROC-LOGISTICS", "process_name": "Inbound logistics to the factory gate", "stage": "INBOUND_LOGISTICS",
             "flow_name": name, "flow_category": "TRANSPORT", "scope_level": "LOGISTICS", "component_group": "logistics",
             "material_key": "sea_freight" if "SEA" in factor_id else "road_freight",
             "quantity": {"mode": "TRANSPORT", "mass_param": mass_param, "distance_param": dist_param, "canonical_unit": "tkm",
                          "conversion_method": "tkm = mass_kg/1000 × distance_km"},
             "factor_id": factor_id, "geography": "IN" if "ROAD" in factor_id else "INTL", "data_geography": "IN" if "ROAD" in factor_id else "GLO",
             "reference_year": 2024, "source_ids": sources, "retrieved_at": "2026-12-13", "provenance_class": prov,
             "pedigree": pedig, "data_status": "ASSUMPTION",
             "limitations": "Distances and loads are stated assumptions (A1–A6, A8), not observed shipments."}
        if active:
            e["active_when"] = active
        e.update(extra)
        return e

    sea_proxy = {"global_proxy": proxy("International shipping default factor (GLEC); no India-specific container data.", "Carrier-specific (Clean Cargo) trade-lane factors for China–India.")}
    road_extra = lambda: {"adaptation": road_adapt()}  # noqa: E731
    sea_ped = ped(3, 3, 1, 4, 3, "Default factor × assumed distance and load.")
    road_ped = ped(3, 3, 4, 2, 2, "Indian factor (2015) × assumed distance and payload.")
    dom_imported = {"cell_origin": "DOMESTIC_INDIA", "material_sourcing": "IMPORTED"} if localisable else {"cell_origin": "DOMESTIC_INDIA"}
    legs = [
        leg("X21", "Sea freight — cells, China → Chennai", "cell_mass_kg_per_kwh", "sea_distance_km", "EF-SEA-CONTAINER", "GLOBAL_PROXY",
            {"cell_origin": "IMPORTED_CHINA"}, sea_ped, [sea, A], sea_proxy),
        leg("X22", "Road freight — cells, Chennai port → pack plant", "cell_mass_kg_per_kwh", "road_port_plant_km", "EF-ROAD-HDV-IN", "INDIAN_ADAPTED",
            {"cell_origin": "IMPORTED_CHINA"}, road_ped, [road, A], road_extra()),
        leg("X23", "Sea freight — imported cell materials → Chennai", "cell_mass_kg_per_kwh", "sea_distance_km", "EF-SEA-CONTAINER", "GLOBAL_PROXY",
            dom_imported, sea_ped, [sea, A], sea_proxy),
        leg("X24", "Road freight — cell materials, Chennai port → Indian cell plant", "cell_mass_kg_per_kwh", "road_port_plant_km", "EF-ROAD-HDV-IN",
            "INDIAN_ADAPTED", dom_imported, road_ped, [road, A], road_extra()),
        leg("X25", "Road freight — cells, Indian cell plant → pack plant", "cell_mass_kg_per_kwh", "road_cell_to_pack_km", "EF-ROAD-HDV-IN",
            "INDIAN_ADAPTED", {"cell_origin": "DOMESTIC_INDIA"}, road_ped, [road, A], road_extra()),
        leg("X26", "Road freight — pack components, domestic suppliers → pack plant", "pack_component_mass_kg_per_kwh", "road_components_km",
            "EF-ROAD-HDV-IN", "INDIAN_ADAPTED", None, road_ped, [road, A], road_extra()),
    ]
    if localisable:
        loc = {"material_sourcing": "INDIA_LOCALISED"}
        legs += [
            leg("X30", "Sea freight — still-imported cell materials (graphite, copper foil, electrolyte, separator, binders) → Chennai",
                "imported_material_mass_kg_per_kwh", "sea_distance_km", "EF-SEA-CONTAINER", "GLOBAL_PROXY", loc, sea_ped, [sea, A], sea_proxy),
            leg("X31", "Road freight — still-imported cell materials, Chennai port → Indian cell plant", "imported_material_mass_kg_per_kwh",
                "road_port_plant_km", "EF-ROAD-HDV-IN", "INDIAN_ADAPTED", loc, road_ped, [road, A], road_extra()),
            leg("X32", "Road freight — Indian-made cathode material and aluminium, Indian suppliers → cell plant", "localised_material_mass_kg_per_kwh",
                "road_indian_materials_km", "EF-ROAD-HDV-IN", "INDIAN_ADAPTED", loc, road_ped, [road, A], road_extra()),
        ]
    return legs


def boundary(gate):
    return {"type": "CRADLE_TO_GATE", "included_stages": CORE, "excluded_stages": OUT, "gate_description": gate, "eol_extension_available": True}


LOCALISABLE = {"X06", "X09", "X12"}  # LFP cell materials with an India-localised alternative (ADR-0016)


def india_sourced(base: dict, *, eid: str, name: str, factor_id: str, sources: list[str], adaptation: dict, pedigree: dict,
                  active: dict | None = None, notes: str | None = None) -> dict:
    """Turn a Global Proxy material exchange into an Indian Adapted one: same quantity basis, Indian factor, documented adaptation."""
    e = json.loads(json.dumps(base))
    e.pop("global_proxy", None)
    e.pop("active_when", None)
    e.update(exchange_id=eid, flow_name=name, factor_id=factor_id, geography="IN", data_geography="IN", source_ids=sources,
             provenance_class="INDIAN_ADAPTED", adaptation=adaptation, pedigree=pedigree)
    if active:
        e["active_when"] = active
    if notes:
        e["notes"] = notes
    return e


INDIAN_PACK_FACTORS = {
    "steel": ("EF-STEEL-IN", ["SRC-MOS-STEEL-2024"], "EF-STEEL", ("SRC-WORLDSTEEL-2025", "ghg_intensity_crude_steel_2024"), "steel"),
    "stainless_steel": ("EF-STAINLESS-IN", ["SRC-JSL-ESG-FY25"], "EF-STAINLESS", ("SRC-OUTOKUMPU-2023-SS", "stainless_global_average_2023"), "stainless-steel"),
}


def indian_pack_part(e: dict) -> dict:
    """Pack steel and stainless parts come from Indian suppliers in every scenario (domestic freight leg X26/N26)."""
    fid, refs, gfid, (gsrc, gkey), what = INDIAN_PACK_FACTORS[e["material_key"]]
    return india_sourced(
        e, eid=e["exchange_id"], name=e["flow_name"], factor_id=fid, sources=[*e["source_ids"], *refs],
        adaptation={"method": f"Bought from Indian suppliers (domestic freight leg): the BatPaC/GREET automotive pack proportion is kept for the quantity and the "
                              f"global {what} factor is replaced by the Indian factor {fid}.",
                    "parameters": {"quantity_basis": "BatPaC/GREET pack proportions (Shukla et al. 2026, Table S2)", "indian_factor": fid},
                    "equation": "kg per kWh (BatPaC share × pack mass) × EF_India",
                    "references": refs,
                    "original_value_note": f"Global factor used before register v1.2.0: {gfid} ({sv(gsrc, gkey)} kgCO2e/kg)."},
        pedigree=ped(3, 3, 1, 2, 4, "BatPaC automotive pack proportions (global) with an Indian material factor."))


def localised_cell_materials(by_id: dict[str, dict]) -> list[dict]:
    """India-localised alternatives for the LFP cathode material and the aluminium foil and can (material_sourcing = INDIA_LOCALISED)."""
    ees, vm = "SRC-EES-2025-LFP", "SRC-VERMA-2026-MINERALS"
    loc = {"material_sourcing": "INDIA_LOCALISED"}
    st = lfp_cam_stoichiometry()
    gz_refs = [GEI, "SRC-NALCO-ES-2024"]
    al_method = ("Made in India from Indian primary aluminium: the cell design quantity (EES 2025 BOM) is kept and the global dataset is replaced by the "
                 "production-weighted CCTS smelter and refinery baselines (EF-AL-IN).")
    al_note = "Semi-fabrication ({}) is not in EF-AL-IN, so this is a lower bound for the Indian-made part."
    return [
        india_sourced(by_id["X06"], eid="X27", name="LFP cathode active material — made in India", factor_id="EF-LFP-CAM-IN",
                      sources=[ees, vm, "SRC-IUPAC-2021-ATOMIC"], active=loc,
                      adaptation={"method": "Cathode material synthesised in India: the cell design quantity (EES 2025 BOM) is kept and the factor comes from an "
                                            "India-specific LCA (Indian grid, imported precursors), converted per kg with the iron-limited stoichiometric CAM mass.",
                                  "parameters": {"study_value_kgco2e_per_kwh_pack": sv(vm, "lfp_cam_gwp_per_kwh_pack"), "cam_kg_per_kwh_pack": round(st["cam_fe"], 4)},
                                  "equation": "kg CAM per kWh × (27.6 kgCO2e/kWh_pack ÷ m_CAM,study)",
                                  "references": [vm, "SRC-IUPAC-2021-ATOMIC"],
                                  "original_value_note": f"Imported-material case (X06) keeps the global factor EF-LFP-CAM ({sv(ees, 'cf_lfp_cam')} kgCO2e/kg)."},
                      pedigree=ped(2, 3, 1, 2, 3, "Representative cell BOM with an India-specific cathode-material footprint."),
                      notes="PLI-ACC localisation pathway: LFP cathode plants are at pilot or announced scale in India (IISD 2024)."),
        india_sourced(by_id["X09"], eid="X28", name="Aluminium current-collector foil — Indian primary aluminium", factor_id="EF-AL-IN",
                      sources=[ees, *gz_refs], active=loc,
                      adaptation={"method": al_method, "parameters": {"indian_factor": "EF-AL-IN"}, "equation": "kg foil per kWh × EF-AL-IN",
                                  "references": gz_refs, "original_value_note": f"Imported-material case (X09) keeps EF-AL-FOIL (global market dataset)."},
                      pedigree=ped(2, 3, 1, 2, 3, "Representative cell BOM with Indian primary-aluminium baselines; foil rolling excluded."),
                      notes=al_note.format("foil rolling and annealing")),
        india_sourced(by_id["X12"], eid="X29", name="Cell housing (aluminium can) — Indian primary aluminium", factor_id="EF-AL-IN",
                      sources=[ees, *gz_refs], active=loc,
                      adaptation={"method": al_method, "parameters": {"indian_factor": "EF-AL-IN"}, "equation": "kg can per kWh × EF-AL-IN",
                                  "references": gz_refs, "original_value_note": f"Imported-material case (X12) keeps EF-AL-HOUSING ({sv(ees, 'cf_housing_aluminium')} kgCO2e/kg)."},
                      pedigree=ped(2, 3, 1, 2, 3, "Representative cell BOM with Indian primary-aluminium baselines; can forming excluded."),
                      notes=al_note.format("can drawing and forming")),
    ]


def localisation_params(cell_mass: float, localised_mass: float) -> list[dict]:
    A = "SRC-HV-ASSUMPTIONS"
    return [
        param("localised_material_mass_kg_per_kwh", "Cell-material mass made in India (cathode material, aluminium foil and can)", r6(localised_mass), "kg", "SOURCED",
              ["SRC-EES-2025-LFP"], FIXED, "Mass basis for the Indian-supplier freight leg in the Made-in-India pathway.", overridable=False),
        param("imported_material_mass_kg_per_kwh", "Cell-material mass still imported in the Made-in-India pathway", r6(cell_mass - localised_mass), "kg", "SOURCED",
              ["SRC-EES-2025-LFP"], FIXED, "Cell mass minus the India-made cathode material and aluminium.", overridable=False),
        param("road_indian_materials_km", "Road distance, Indian cell-material suppliers → Indian cell plant", sv(A, "road_indian_materials_km"), "km", "ASSUMPTION", [A],
              {"kind": "UNIFORM", "low": 600, "high": 2000, "justification": "Assumption A8: Odisha/Chhattisgarh smelters to Tamil Nadu (≈1,500–1,800 km) versus nearer cathode plants.",
               "source_ids": [A]}, lo=0.0),
    ]


def build_lfp() -> dict:
    ees = "SRC-EES-2025-LFP"
    g = "SRC-SHUKLA-2026-GREET"
    cell_wh = sv(ees, "cell_energy_wh")
    to_kg_kwh = lambda grams: grams / cell_wh  # g/Wh == kg/kWh  # noqa: E731
    method = f"g per cell ÷ {cell_wh} Wh per cell = kg per kWh_cell; 1 kWh_cell per kWh pack energy"
    ped_bom = ped(2, 3, 1, 4, 2, "Peer-reviewed prismatic LFP cell design (EES 2025) used as the representative cell.")
    reason = "No Indian cell bill-of-materials or supplier dataset is available; representative open cell design used."
    target = "Supplier-declared cell BOM from an Indian pack assembler or cell plant."
    cut = lambda why, ev: {"type": "CUT_OFF", "reason": why, "evidence_source_ids": ev}  # noqa: E731
    X = []
    rows = [
        ("X01", "Graphite anode active material (75/25 synthetic/natural)", "bom_anode_aam_g", "EF-GRAPHITE-BLEND", "graphite", None),
        ("X02", "CMC binder (anode)", "bom_cmc_g", "EF-CMC", "cmc", None),
        ("X03", "SBR binder (anode)", "bom_sbr_g", "EF-SBR", "sbr", None),
        ("X04", "Conductive carbon black (anode)", "bom_cb_anode_g", None, "carbon_black",
         cut("Below 1% of cell mass (0.09%) and below 1% of GHG.", [ees])),
        ("X05", "Copper current-collector foil", "bom_cu_cc_g", "EF-CU-FOIL", "copper_foil", None),
        ("X06", "LFP cathode active material", "bom_cam_g", "EF-LFP-CAM", "cam_lfp", None),
        ("X07", "PVDF binder (cathode)", "bom_pvdf_g", "EF-PVDF", "pvdf", None),
        ("X08", "Conductive carbon black (cathode)", "bom_cb_cathode_g", None, "carbon_black",
         cut("Below 1% of cell mass (0.70%) and GHG ≈0.3% (EES 2025 cathode composite 17.0 kgCO2e/kWh minus CAM and PVDF terms).", [ees])),
        ("X09", "Aluminium current-collector foil", "bom_al_cc_g", "EF-AL-FOIL", "aluminium_foil", None),
        ("X10", "Electrolyte (LiPF6 in carbonate solvents)", "bom_electrolyte_g", "EF-ELECTROLYTE", "electrolyte", None),
        ("X11", "Separator (polyolefin)", "bom_separator_g", "EF-SEPARATOR", "separator", None),
        ("X12", "Cell housing (aluminium prismatic can)", "bom_housing_g", "EF-AL-HOUSING", "aluminium", None),
    ]
    by_id = {}
    for eid, name, key, fid, mkey, excl in rows:
        grams = sv(ees, key)
        e = material(eid, name, "cell", "CELL", lit_qty(grams, "g", to_kg_kwh(grams), method), fid, [ees], ped_bom, reason, target, mkey, excluded=excl)
        if excl:
            e["factor_id"] = None
        if eid in LOCALISABLE:
            e["active_when"] = {"material_sourcing": "IMPORTED"}
        by_id[eid] = e
        X.append(e)
    X += electricity_exchanges()
    X += localised_cell_materials(by_id)
    cell_mass = sv(ees, "cell_mass_g") / cell_wh
    localised_mass = sum(by_id[k]["quantity"]["canonical_value"] for k in sorted(LOCALISABLE))
    cell_share = sv(g, "lfp_cell_level_share_sum") / 100
    pack_scale = cell_mass / cell_share  # kg pack per kWh (BatPaC proportions)
    ped_pack = ped(3, 3, 1, 4, 4, "BatPaC automotive pack design proportions used for e-2W/3W pack-level components (related technology).")
    preason = "No Indian e-2W/3W pack teardown BOM available; BatPaC automotive pack proportions used."
    ptarget = "Teardown or supplier BOM for an Indian e-2W/3W pack (enclosure, BMS, busbars)."
    pmeth = lambda share: f"{share} wt% of BatPaC LFP pack ÷ {sv(g, 'lfp_cell_level_share_sum')} wt% cell-level share × {cell_mass:.6f} kg cells/kWh"  # noqa: E731
    pack_rows = [
        ("X15", "Pack enclosure steel (low-alloyed)", "lfp_steel", "EF-STEEL", "steel", "MATERIAL_PROCESSING", None),
        ("X16", "Stainless-steel parts", "lfp_stainless_steel", "EF-STAINLESS", "stainless_steel", "MATERIAL_PROCESSING", None),
        ("X17", "Battery management system electronics", "lfp_electronic_parts", "EF-BMS", "electronics", "CELL_COMPONENT_MANUFACTURE", None),
        ("X18", "Thermal insulation", "lfp_thermal_insulation", None, "insulation", "MATERIAL_PROCESSING",
         cut("0.3% of pack mass and <1% of GHG (Llamas-Orozco et al. 2023: insulation each <1% of total GHG).", ["SRC-LLAMAS-OROZCO-2023", g])),
        ("X19", "Coolant (ethylene glycol)", "lfp_coolant_glycol", None, "coolant", "MATERIAL_PROCESSING",
         {"type": "DESIGN", "reason": "Representative-system choice A7: e-2W/3W packs modelled as air/passively cooled; BatPaC liquid-cooling glycol (3.7 wt%) excluded. Reviewer to confirm.",
          "evidence_source_ids": ["SRC-HV-ASSUMPTIONS", "SRC-LLAMAS-OROZCO-2023"], "screening_note": "Coolant is also <1% of GHG in GREET-based packs (Llamas-Orozco et al. 2023)."}),
    ]
    pack_mass_included = 0.0
    for eid, name, key, fid, mkey, stage, excl in pack_rows:
        share = sv(g, key)
        kg = share / 100 * pack_scale
        e = material(eid, name, "pack", "PACK", lit_qty(share, "%", kg, pmeth(share)), fid, [g], ped_pack, preason, ptarget, mkey,
                     stage=stage, excluded=excl, category="COMPONENT" if mkey == "electronics" else "MATERIAL")
        e["quantity"]["original_unit"] = "%"
        if mkey in INDIAN_PACK_FACTORS:
            e = indian_pack_part(e)
        if excl:
            e["factor_id"] = None
        else:
            pack_mass_included += kg
        X.append(e)
    X.append(pack_assembly_exchange())
    X += freight_exchanges(localisable=True)
    ce = param("cell_energy_intensity", "Cell production energy (modelled as electricity)", sv("SRC-DEGEN-2023", "lfp_cell_production_energy"), "kWh", "SOURCED",
               ["SRC-DEGEN-2023", "SRC-KALLITSIS-2024"],
               {"kind": "TRIANGULAR", "low": sv("SRC-DEGEN-2023", "literature_range_low"), "mode": sv("SRC-DEGEN-2023", "lfp_cell_production_energy"),
                "high": sv("SRC-DEGEN-2023", "literature_range_high"),
                "justification": "Mode at Degen et al. (2023) LFP factory model (37.5 kWh/kWh_cell); bounds from the literature range Degen et al. cite (30–55).",
                "source_ids": ["SRC-DEGEN-2023"]},
               "kWh of production energy per kWh of cell capacity.", pedigree=ped(2, 3, 1, 4, 2), lo=0.0)
    return {
        "product_system_id": "PS-LFP-E2W3W-PACK",
        "type": "BATTERY_PACK",
        "name": "Representative e-2W/3W LFP battery pack — assembled in India",
        "chemistry": "LFP",
        "application": "Electric two- and three-wheelers (e-2W/e-3W), India",
        "functional_unit": {"description": "1 kWh of nominal battery-pack energy", "quantity": 1.0, "unit": "kWh", "basis": "NOMINAL_PACK_ENERGY"},
        "reference_flow": "Cells providing 1 kWh nominal energy plus the associated pack components (enclosure, BMS), delivered to the pack-assembly gate.",
        "boundary": boundary("Pack-assembly plant gate, Tamil Nadu EV cluster (Hosur/Krishnagiri), India — assumption"),
        "declared_masses": {"cell_mass_kg_per_fu": r6(cell_mass), "pack_mass_kg_per_fu": r6(pack_scale), "mass_balance_tolerance_pct": 2.0,
                            "derivation": f"Cell: {sv(ees, 'cell_mass_g')} g / {cell_wh} Wh (EES 2025 Table 3). Pack: cell mass ÷ BatPaC LFP cell-level share {sv(g, 'lfp_cell_level_share_sum')} wt%."},
        "parameters": common_params(cell_mass, pack_mass_included, ce) + localisation_params(cell_mass, localised_mass),
        "exchanges": X,
        "factory_location": "IN-TN",
        "cell_format": f"Large-format prismatic LFP/graphite, {cell_wh} Wh, {sv(ees, 'cell_mass_g')} g (EES 2025 reference cell)",
        "representative_system_notes": [
            "Cell inventory: EES 2025 LFP/graphite prismatic cell (peer-reviewed, CC BY 3.0).",
            "Pack-level components: BatPaC v5.0 / R&D GREET 2023 automotive LFP pack proportions (Global Proxy for e-2W/3W).",
            "Liquid coolant excluded (assumption A7: air-cooled e-2W/3W design).",
            "Pack steel and stainless parts come from Indian suppliers in every scenario: Ministry of Steel national average and Jindal Stainless inventory.",
            "Baseline scenario: cells imported from China (most 'Indian' packs today), pack assembled in India (abstract §4.2 scenario A).",
            "Made-in-India pathway (ADR-0016): cells made in India with Indian cathode material (Verma et al. 2026) and Indian primary aluminium (CCTS baselines).",
        ],
        "synthetic": False,
        "notes": "Blended framework: Global Proxy and Indian Adapted inputs remain. Not a verified result for any specific commercial vehicle.",
    }


def build_nmc811() -> dict:
    g = "SRC-SHUKLA-2026-GREET"
    cell_se = sv("SRC-PEISELER-2024", "nmc_cell_specific_energy")
    cell_mass = 1.0 / cell_se
    cell_keys = ["nmc811_cam", "nmc811_graphite", "nmc811_binder", "nmc811_copper", "nmc811_aluminium", "nmc811_lipf6", "nmc811_ec", "nmc811_dmc",
                 "nmc811_pp", "nmc811_pe", "nmc811_polymer", "nmc811_pet"]
    cell_share = sum(sv(g, k) for k in cell_keys)
    pack_scale = cell_mass / (cell_share / 100)
    ped_bom = ped(3, 3, 1, 4, 3, "BatPaC/GREET automotive cell composition scaled to the Peiseler et al. (2024) NMC cell specific energy.")
    reason = "No Indian NMC811 cell BOM available; BatPaC/GREET composition used."
    target = "Supplier-declared NMC811 cell BOM."
    meth = lambda shares: f"{'+'.join(str(s) for s in shares)} wt% ÷ {cell_share:.1f} wt% cell-level share × {cell_mass:.4f} kg/kWh_cell (Peiseler 0.25 kWh/kg)"  # noqa: E731
    cut = lambda why, ev: {"type": "CUT_OFF", "reason": why, "evidence_source_ids": ev}  # noqa: E731
    X = []
    rows = [
        ("N01", "NMC811 cathode active material", ["nmc811_cam"], "EF-NMC811-CAM", "cam_nmc811", None),
        ("N02", "Graphite anode active material (75/25 synthetic/natural)", ["nmc811_graphite"], "EF-GRAPHITE-BLEND", "graphite", None),
        ("N03", "PVDF binder", ["nmc811_binder"], "EF-PVDF", "pvdf", None),
        ("N04", "Copper (foil, tabs)", ["nmc811_copper"], "EF-CU-FOIL", "copper_foil", None),
        ("N05", "Aluminium (foil + casing, aggregate)", ["nmc811_aluminium"], "EF-AL-IAI", "aluminium", None),
        ("N06", "Electrolyte (LiPF6 + EC + DMC)", ["nmc811_lipf6", "nmc811_ec", "nmc811_dmc"], "EF-ELECTROLYTE", "electrolyte", None),
        ("N07", "Separator (PP + PE)", ["nmc811_pp", "nmc811_pe"], "EF-SEPARATOR", "separator", None),
        ("N08", "Plastic parts (unspecified polymer)", ["nmc811_polymer"], None, "plastics",
         cut("0.9% of pack mass and <1% of GHG (Llamas-Orozco et al. 2023: plastics each <1%).", ["SRC-LLAMAS-OROZCO-2023", g])),
        ("N09", "PET film", ["nmc811_pet"], None, "plastics", cut("0.2% of pack mass and <1% of GHG.", ["SRC-LLAMAS-OROZCO-2023", g])),
    ]
    for eid, name, keys, fid, mkey, excl in rows:
        shares = [sv(g, k) for k in keys]
        kg = sum(shares) / cell_share * cell_mass
        e = material(eid, name, "cell", "CELL", lit_qty(round(sum(shares), 4), "%", kg, meth(shares)), fid, [g, "SRC-PEISELER-2024"], ped_bom, reason, target, mkey,
                     excluded=excl)
        if excl:
            e["factor_id"] = None
        X.append(e)
    for e in electricity_exchanges():
        e = dict(e)
        e["exchange_id"] = e["exchange_id"].replace("X", "N")
        X.append(e)
    ped_pack = ped(3, 3, 1, 4, 4, "BatPaC automotive pack design proportions used for e-2W/3W pack-level components.")
    preason = "No Indian e-2W/3W pack teardown BOM available; BatPaC automotive pack proportions used."
    ptarget = "Teardown or supplier BOM for an Indian e-2W/3W pack."
    pmeth = lambda share: f"{share} wt% of BatPaC NMC811 pack ÷ {cell_share:.1f} wt% cell-level share × {cell_mass:.4f} kg cells/kWh"  # noqa: E731
    pack_rows = [
        ("N15", "Pack enclosure steel (low-alloyed)", "nmc811_steel", "EF-STEEL", "steel", "MATERIAL_PROCESSING", None),
        ("N16", "Stainless-steel parts", "nmc811_stainless_steel", "EF-STAINLESS", "stainless_steel", "MATERIAL_PROCESSING", None),
        ("N17", "Battery management system electronics", "nmc811_electronic_parts", "EF-BMS", "electronics", "CELL_COMPONENT_MANUFACTURE", None),
        ("N18", "Thermal insulation", "nmc811_thermal_insulation", None, "insulation", "MATERIAL_PROCESSING",
         cut("0.4% of pack mass and <1% of GHG (Llamas-Orozco et al. 2023).", ["SRC-LLAMAS-OROZCO-2023", g])),
        ("N19", "Coolant (ethylene glycol)", "nmc811_coolant_glycol", None, "coolant", "MATERIAL_PROCESSING",
         {"type": "DESIGN", "reason": "Representative-system choice A7: air/passively cooled e-2W/3W pack; BatPaC glycol (4.1 wt%) excluded. Reviewer to confirm.",
          "evidence_source_ids": ["SRC-HV-ASSUMPTIONS", "SRC-LLAMAS-OROZCO-2023"]}),
    ]
    pack_mass_included = 0.0
    for eid, name, key, fid, mkey, stage, excl in pack_rows:
        share = sv(g, key)
        kg = share / 100 * pack_scale
        e = material(eid, name, "pack", "PACK", lit_qty(share, "%", kg, pmeth(share)), fid, [g], ped_pack, preason, ptarget, mkey,
                     stage=stage, excluded=excl, category="COMPONENT" if mkey == "electronics" else "MATERIAL")
        if mkey in INDIAN_PACK_FACTORS:
            e = indian_pack_part(e)
        if excl:
            e["factor_id"] = None
        else:
            pack_mass_included += kg
        X.append(e)
    pa = pack_assembly_exchange()
    pa["exchange_id"] = "N20"
    X.append(pa)
    for e in freight_exchanges():
        e = dict(e)
        e["exchange_id"] = e["exchange_id"].replace("X", "N")
        X.append(e)
    lo, hi = sv("SRC-DEGEN-2023", "ni_lib_cell_production_energy_low"), sv("SRC-DEGEN-2023", "ni_lib_cell_production_energy_high")
    ce = param("cell_energy_intensity", "Cell production energy (modelled as electricity)", (lo + hi) / 2, "kWh", "SOURCED", ["SRC-DEGEN-2023", "SRC-KALLITSIS-2024"],
               {"kind": "UNIFORM", "low": lo, "high": hi, "justification": "Degen et al. (2023): nickel-cathode LIBs 20–29 kWh_prod per kWh_cell; base = midpoint.",
                "source_ids": ["SRC-DEGEN-2023"]}, "kWh of production energy per kWh of cell capacity.", pedigree=ped(2, 3, 1, 4, 2), lo=0.0)
    total_shares = cell_share + sum(sv(g, k) for k in ["nmc811_steel", "nmc811_stainless_steel", "nmc811_thermal_insulation", "nmc811_coolant_glycol", "nmc811_electronic_parts"])
    return {
        "product_system_id": "PS-NMC811-E2W3W-PACK",
        "type": "BATTERY_PACK",
        "name": "Representative e-2W/3W NMC811 battery pack — assembled in India (chemistry comparison variant)",
        "chemistry": "NMC811",
        "application": "Electric two- and three-wheelers (e-2W/e-3W), India",
        "functional_unit": {"description": "1 kWh of nominal battery-pack energy", "quantity": 1.0, "unit": "kWh", "basis": "NOMINAL_PACK_ENERGY"},
        "reference_flow": "Cells providing 1 kWh nominal energy plus pack components, delivered to the pack-assembly gate.",
        "boundary": boundary("Pack-assembly plant gate, Tamil Nadu EV cluster, India — assumption"),
        "declared_masses": {"cell_mass_kg_per_fu": r6(cell_mass), "pack_mass_kg_per_fu": r6(pack_scale), "mass_balance_tolerance_pct": 2.0,
                            "derivation": f"Cell: 1 / {cell_se} kWh/kg (Peiseler 2024 NMC scalar). Pack: cell mass ÷ BatPaC NMC811 cell-level share {cell_share:.1f} wt% "
                                          f"(Table S2 shares sum to {total_shares:.1f}%, a 0.1-point rounding gap)."},
        "parameters": common_params(cell_mass, pack_mass_included, ce),
        "exchanges": X,
        "factory_location": "IN-TN",
        "cell_format": "Automotive NMC811/graphite cell (BatPaC composition; 250 Wh/kg cell scalar)",
        "representative_system_notes": [
            "Cell composition: BatPaC v5.0 / R&D GREET 2023 NMC811 shares scaled to the Peiseler et al. (2024) 0.25 kWh/kg NMC cell scalar.",
            "Same pack-level, freight and electricity structure as the LFP case for comparability; data sources differ (flagged in comparisons).",
        ],
        "synthetic": False,
        "notes": "Chemistry comparison variant. Aluminium is an aggregate (foil + casing) — resolution differs from the LFP case.",
    }


def build_powertrain_synthetic() -> dict:
    S = "SRC-HV-SYNTHETIC"
    syn_ped = ped(5, 5, 5, 5, 5, "SYNTHETIC quantity — schema demonstration only.")

    def part(eid, name, group, kg, fid, mkey, src):
        e = material(eid, name, group, "POWERTRAIN", {"mode": "LITERAL", "original_value": kg, "original_unit": "kg",
                                                     "conversion_method": "none (synthetic kg per powertrain)", "conversion_factor": 1.0, "canonical_value": kg,
                                                     "canonical_unit": "kg", "uncertainty": {"kind": "NOT_QUANTIFIED", "reason_not_quantified": "Synthetic value — no evidence base for a distribution."}},
                     fid, [S] + src, syn_ped, "Synthetic schema demonstration.", "Teardown BOM of a representative Indian e-2W powertrain.", mkey,
                     stage="CELL_COMPONENT_MANUFACTURE" if mkey == "electronics" else "MATERIAL_PROCESSING")
        e["data_status"] = "SYNTHETIC"
        e["limitations"] = "SYNTHETIC quantity: never presented as observed data."
        if fid is None:
            e["data_status"] = "UNRESOLVED"
            e["limitations"] = "SYNTHETIC quantity and no sourced emission factor in the register — unresolved, excluded from totals."
            e["factor_id"] = None
        return e

    X = [
        part("P01", "Motor — copper winding", "motor", 1.5, "EF-COPPER-CATHODE", "copper", ["SRC-ICA-2023"]),
        part("P02", "Motor — electrical-steel laminations", "motor", 4.0, "EF-STEEL", "steel", ["SRC-WORLDSTEEL-2025"]),
        part("P03", "Motor — NdFeB permanent magnets", "motor", 0.6, None, "ndfeb", []),
        part("P04", "Motor — aluminium housing", "motor", 2.5, "EF-AL-IAI", "aluminium", ["SRC-IAI-2023"]),
        part("P05", "Controller — power electronics (PCBA)", "controller", 0.5, "EF-BMS", "electronics", ["SRC-LLAMAS-OROZCO-2023"]),
        part("P06", "Controller — aluminium heat sink", "controller", 0.6, "EF-AL-IAI", "aluminium", ["SRC-IAI-2023"]),
        part("P07", "Charger — electronics", "charger", 0.8, "EF-BMS", "electronics", ["SRC-LLAMAS-OROZCO-2023"]),
        part("P08", "Charger — plastic enclosure", "charger", 0.5, None, "plastics", []),
        part("P09", "DC-DC converter — electronics", "dcdc", 0.3, "EF-BMS", "electronics", ["SRC-LLAMAS-OROZCO-2023"]),
        part("P10", "DC-DC converter — aluminium", "dcdc", 0.2, "EF-AL-IAI", "aluminium", ["SRC-IAI-2023"]),
    ]
    pa = pack_assembly_exchange()
    pa.update({"exchange_id": "P11", "flow_name": "Electricity, powertrain assembly (India)", "process_name": "Powertrain assembly (India)", "scope_level": "POWERTRAIN",
               "component_group": "powertrain_assembly"})
    X.append(pa)
    mass = round(sum(x["quantity"]["canonical_value"] for x in X if x["quantity"]["mode"] == "LITERAL"), 6)
    A = "SRC-HV-ASSUMPTIONS"
    fr = {"exchange_id": "P12", "process_id": "PROC-LOGISTICS", "process_name": "Inbound logistics to the factory gate", "stage": "INBOUND_LOGISTICS",
          "flow_name": "Road freight — powertrain components → assembly plant", "flow_category": "TRANSPORT", "scope_level": "LOGISTICS",
          "component_group": "logistics", "material_key": "road_freight",
          "quantity": {"mode": "TRANSPORT", "mass_param": "powertrain_mass_kg", "distance_param": "road_components_km", "canonical_unit": "tkm",
                       "conversion_method": "tkm = mass_kg/1000 × distance_km"},
          "factor_id": "EF-ROAD-HDV-IN", "geography": "IN", "data_geography": "IN", "reference_year": 2015, "source_ids": ["SRC-INDIAGHGP-2015-ROAD", A, S],
          "retrieved_at": "2026-12-13", "provenance_class": "INDIAN_ADAPTED",
          "adaptation": {"method": "India GHG Program HDV per-km factor ÷ assumed payload.", "parameters": {"payload_param": "road_payload_t"},
                         "references": ["SRC-INDIAGHGP-2015-ROAD", A]},
          "pedigree": ped(3, 3, 4, 2, 2), "data_status": "SYNTHETIC", "limitations": "Mass basis is synthetic."}
    X.append(fr)
    return {
        "product_system_id": "PS-E2W-POWERTRAIN-SYNTH",
        "type": "ELECTRIC_POWERTRAIN",
        "name": "Representative e-2W electric powertrain — SYNTHETIC schema demonstration (not a result)",
        "chemistry": None,
        "application": "Electric two-wheeler hub/mid-drive powertrain (motor, controller, charger, DC-DC)",
        "functional_unit": {"description": "One representative e-2W powertrain (motor + controller + charger + DC-DC converter)", "quantity": 1.0,
                            "unit": "item", "basis": "REPRESENTATIVE_POWERTRAIN", "per_kg_reporting": True},
        "reference_flow": "One assembled powertrain set at the assembly gate (synthetic masses).",
        "boundary": boundary("Powertrain assembly gate, India — synthetic"),
        "declared_masses": {"product_mass_kg": mass, "mass_balance_tolerance_pct": 2.0, "derivation": "Sum of synthetic component masses."},
        "parameters": [
            param("powertrain_mass_kg", "Powertrain mass (synthetic)", mass, "kg", "SYNTHETIC", [S], FIXED, overridable=False),
            param("road_components_km", "Road distance, component suppliers → assembly plant", sv(A, "road_domestic_components_km"), "km", "ASSUMPTION", [A], FIXED),
            param("road_payload_t", "Average heavy-duty truck payload", sv(A, "road_payload_t"), "t", "ASSUMPTION", [A], FIXED, lo=0.1),
            param("recycled_al_share", "Recycled share of aluminium", 0.0, "fraction", "ASSUMPTION", [A], FIXED, lo=0.0, hi=1.0),
            param("recycled_steel_share", "Recycled share of steel", 0.0, "fraction", "ASSUMPTION", [A], FIXED, lo=0.0, hi=1.0),
        ],
        "exchanges": X,
        "factory_location": "IN",
        "cell_format": None,
        "representative_system_notes": ["All component masses are SYNTHETIC placeholders for schema/UI demonstration (features.md §12.3: do not fake a second case study)."],
        "synthetic": True,
        "notes": "SYNTHETIC — demonstrates the powertrain functional unit, per-kg reporting and the pack-vs-powertrain comparison block. Not a result.",
    }


# ======================================================================================
# 4. Benchmarks, GWP, scenario templates, EOL options
# ======================================================================================
def build_benchmarks() -> list[dict]:
    ees, pei, bd, ll, ka = "SRC-EES-2025-LFP", "SRC-PEISELER-2024", "SRC-BATTERYDESIGN-CORRIDOR", "SRC-LLAMAS-OROZCO-2023", "SRC-KALLITSIS-2024"
    total, an, ca, pr = (sv(ees, k) for k in ("benchmark_lfp_cell_blend_75_25", "benchmark_anode_composite", "benchmark_cathode_composite", "benchmark_cell_production"))
    return [
        {"benchmark_id": "BM-EES-2025-LFP-CELL", "kind": "REPRODUCTION", "label": "EES 2025 LFP prismatic cell (DE production, 75/25 graphite blend)",
         "chemistry": "LFP", "level": "CELL", "functional_unit": "1 kWh cell energy", "boundary": "cradle-to-gate (cell)", "geography": "DE",
         "year": 2025, "method": "ecoinvent 3.9.1 background; GWP as reported", "value": total, "unit": "kgCO2e/kWh",
         "components": {"anode_composite": an, "cathode_composite": ca, "cell_production": pr, "other_derived": round(total - an - ca - pr, 4)},
         "component_notes": {"other_derived": "Derived by subtraction (total − anode − cathode − production): foils, electrolyte, separator, housing."},
         "reproduction_config": {"settings": {"scope_level_filter": "CELL", "electricity_location_override": "DE_BENCHMARK"},
                                 "parameter_overrides": {"graphite_synthetic_share": 0.75}},
         "component_map": {"anode_composite": ["graphite", "cmc", "sbr"], "cathode_composite": ["cam_lfp", "pvdf"],
                           "cell_production": ["electricity"], "other_derived": ["copper_foil", "aluminium_foil", "electrolyte", "separator", "aluminium"]},
         "source_ids": [ees], "confidence": "HIGH", "applies_to_product_system": "PS-LFP-E2W3W-PACK"},
        {"benchmark_id": "BM-PEISELER-2024-LFP", "kind": "CORRIDOR", "label": "Peiseler et al. 2024 — LFP cell P5–P95",
         "chemistry": "LFP", "level": "CELL", "functional_unit": "1 kWh cell energy", "boundary": "cradle-to-gate (cell)",
         "geography": "Global production mix (CN/US/EU/KR-JP, 2030 announcements)", "year": 2024, "method": "ecoinvent 3.9.1 + emission curves (kgCO2)",
         "low": sv(pei, "lfp_cell_p5"), "median": sv(pei, "lfp_cell_p50"), "high": sv(pei, "lfp_cell_p95"), "unit": "kgCO2/kWh", "source_ids": [pei], "confidence": "HIGH"},
        {"benchmark_id": "BM-PEISELER-2024-NMC811", "kind": "CORRIDOR", "label": "Peiseler et al. 2024 — NMC811 cell P5–P95",
         "chemistry": "NMC811", "level": "CELL", "functional_unit": "1 kWh cell energy", "boundary": "cradle-to-gate (cell)",
         "geography": "Global production mix (CN/US/EU/KR-JP, 2030 announcements)", "year": 2024, "method": "ecoinvent 3.9.1 + emission curves (kgCO2)",
         "low": sv(pei, "nmc811_cell_p5"), "median": sv(pei, "nmc811_cell_p50"), "high": sv(pei, "nmc811_cell_p95"), "unit": "kgCO2/kWh", "source_ids": [pei], "confidence": "HIGH"},
        {"benchmark_id": "BM-ABSTRACT-LFP-CORRIDOR", "kind": "CORRIDOR", "label": "Abstract corridor — LFP cell 31–71 (secondary compilation)",
         "chemistry": "LFP", "level": "CELL", "functional_unit": "1 kWh cell energy", "boundary": "cradle-to-gate (cell)", "geography": "Mixed (secondary)",
         "year": 2025, "method": "Mixed", "low": sv(bd, "lfp_cell_low"), "high": sv(bd, "lfp_cell_high"), "unit": "kgCO2e/kWh", "source_ids": [bd], "confidence": "LOW"},
        {"benchmark_id": "BM-ABSTRACT-NMC811-CORRIDOR", "kind": "CORRIDOR", "label": "Abstract corridor — NMC811 cell 59–115 (secondary compilation)",
         "chemistry": "NMC811", "level": "CELL", "functional_unit": "1 kWh cell energy", "boundary": "cradle-to-gate (cell)", "geography": "Mixed (secondary)",
         "year": 2025, "method": "Mixed", "low": sv(bd, "nmc811_cell_low"), "high": sv(bd, "nmc811_cell_high"), "unit": "kgCO2e/kWh", "source_ids": [bd], "confidence": "LOW"},
        {"benchmark_id": "BM-LLAMAS-2023-LFP-PACK", "kind": "POINT", "label": "Llamas-Orozco et al. 2023 — LFP pack, global average (GREET-based)",
         "chemistry": "LFP", "level": "PACK", "functional_unit": "1 kWh pack energy", "boundary": "cradle-to-gate (pack)", "geography": "GLO",
         "year": 2023, "method": "GREET (as reported)", "value": sv(ll, "lfp_pack_global"), "unit": "kgCO2e/kWh", "source_ids": [ll], "confidence": "MEDIUM"},
        {"benchmark_id": "BM-LLAMAS-2023-NMC811-PACK", "kind": "POINT", "label": "Llamas-Orozco et al. 2023 — NMC811 pack, global average (GREET-based)",
         "chemistry": "NMC811", "level": "PACK", "functional_unit": "1 kWh pack energy", "boundary": "cradle-to-gate (pack)", "geography": "GLO",
         "year": 2023, "method": "GREET (as reported)", "value": sv(ll, "nmc811_pack_global"), "unit": "kgCO2e/kWh", "source_ids": [ll], "confidence": "MEDIUM"},
        {"benchmark_id": "BM-KALLITSIS-2024-LFP-MATERIALS", "kind": "POINT", "label": "Kallitsis et al. 2024 — LFP cell materials-only median",
         "chemistry": "LFP", "level": "CELL_MATERIALS", "functional_unit": "1 kWh cell energy", "boundary": "cradle-to-gate (cell materials only)", "geography": "GLO",
         "year": 2024, "method": "Monte Carlo median", "value": sv(ka, "materials_only_median_lfp"), "unit": "kgCO2e/kWh", "source_ids": [ka], "confidence": "MEDIUM"},
        {"benchmark_id": "BM-KALLITSIS-2024-NMC811-MATERIALS", "kind": "POINT", "label": "Kallitsis et al. 2024 — NMC811 cell materials-only median",
         "chemistry": "NMC811", "level": "CELL_MATERIALS", "functional_unit": "1 kWh cell energy", "boundary": "cradle-to-gate (cell materials only)", "geography": "GLO",
         "year": 2024, "method": "Monte Carlo median", "value": sv(ka, "materials_only_median_nmc811"), "unit": "kgCO2e/kWh", "source_ids": [ka], "confidence": "MEDIUM"},
        {"benchmark_id": "BM-ABSTRACT-LOCATION", "kind": "CONTEXT", "label": "Abstract location context — Europe ~57, US/S. Korea ~67, China 90–96 (chemistry unspecified)",
         "chemistry": "UNSPECIFIED", "level": "CELL", "functional_unit": "1 kWh cell energy", "boundary": "cradle-to-gate (cell)", "geography": "EU / US-KR / CN",
         "year": 2025, "method": "Mixed (secondary)", "points": {"Europe": sv(bd, "location_europe"), "US/S. Korea": sv(bd, "location_us_korea"),
                                                                  "China (low)": sv(bd, "location_china_low"), "China (high)": sv(bd, "location_china_high")},
         "unit": "kgCO2e/kWh", "source_ids": [bd], "confidence": "LOW"},
    ]


def build_gwp() -> dict:
    s = "SRC-IPCC-AR6-WG1-CH7"
    return {"method_id": "IPCC-AR6-GWP100", "label": "IPCC AR6 WG1 Table 7.15, GWP100", "source_id": s,
            "factors": {"CO2": sv(s, "gwp100_co2"), "CH4_FOSSIL": sv(s, "gwp100_ch4_fossil"), "CH4_NON_FOSSIL": sv(s, "gwp100_ch4_non_fossil"),
                        "N2O": sv(s, "gwp100_n2o"), "CO2E": 1.0},
            "note": "CO2E components are literature values already characterised by their source; their basis is recorded and mixed bases are flagged in validation."}


def made_in_india_template() -> dict:
    ii = "SRC-IISD-2024-LOCALISATION"
    return {"template_id": "TPL-MADE-IN-INDIA", "name": "Made in India — Indian cells, cathode material and aluminium (localisation pathway)", "kind": "ALTERNATIVE",
            "description": "Cells made in India on the CEA grid, with the LFP cathode material and the aluminium foil and can made in India: the cathode from an "
                           "India-specific LCA (Verma et al. 2026) and the aluminium from the CCTS baselines of all eight Indian smelters and five refineries. "
                           "Graphite, copper foil, electrolyte, separator and binders stay imported because no Indian product data exist yet. "
                           f"Forward-looking: Indian LFP cathode plants are at pilot or announced scale (Altmin {sv(ii, 'altmin_lfp_planned_tpa'):,.0f} t/yr, "
                           f"Himadri {sv(ii, 'himadri_lfp_planned_tpa'):,.0f} t/yr planned) and S&P Global expects about {sv(ii, 'domestic_cell_share_2030_pct'):.0f}% "
                           "of Indian cell demand to be met domestically by 2030 (IISD 2024).",
            "settings": {"cell_origin": "DOMESTIC_INDIA", "material_sourcing": "INDIA_LOCALISED"}, "parameter_overrides": {}, "confidence": "MEDIUM",
            "source_ids": [ii, "SRC-CCTS-GEI-2025", "SRC-VERMA-2026-MINERALS"]}


def build_templates() -> list[dict]:
    return [
        {"template_id": "TPL-BASELINE", "name": "Baseline — imported cells (China), CEA v22.0, all-India T&D", "kind": "BASELINE",
         "description": "Abstract scenario A: cells imported from China, pack assembled in India; CEA v22.0 FY2025-26 with delivered-electricity corrections.",
         "settings": {}, "parameter_overrides": {}, "confidence": "MEDIUM"},
        {"template_id": "TPL-DOMESTIC-CELLS", "name": "Domestic cell manufacturing (India grid)", "kind": "ALTERNATIVE",
         "description": "Abstract scenario B: cells manufactured in India with imported cell materials; pack assembly in India.",
         "settings": {"cell_origin": "DOMESTIC_INDIA"}, "parameter_overrides": {}, "confidence": "MEDIUM"},
        made_in_india_template(),
        {"template_id": "TPL-CEA-V21", "name": "Temporal sensitivity — CEA v21.0 (FY 2024-25)", "kind": "SENSITIVITY",
         "description": "Same as the selected cell origin but with the FY 2024-25 grid factor.", "settings": {"cea_edition": "CEA_V21_FY2024_25", "cell_origin": "DOMESTIC_INDIA"},
         "parameter_overrides": {}, "confidence": "HIGH"},
        {"template_id": "TPL-CEA-V20", "name": "Temporal sensitivity — CEA v20.0 (FY 2023-24)", "kind": "SENSITIVITY",
         "description": "FY 2023-24 grid factor.", "settings": {"cea_edition": "CEA_V20_FY2023_24", "cell_origin": "DOMESTIC_INDIA"}, "parameter_overrides": {}, "confidence": "HIGH"},
        {"template_id": "TPL-HV-PLANT", "name": "HV-connected plant — transmission losses only", "kind": "SENSITIVITY",
         "description": "Delivered factor using transmission-only losses (3.55%) for a plant connected at transmission voltage.",
         "settings": {"td_loss_option": "HV_TRANSMISSION_ONLY_2023_24", "cell_origin": "DOMESTIC_INDIA"}, "parameter_overrides": {}, "confidence": "MEDIUM"},
        {"template_id": "TPL-GENERATION-ONLY", "name": "Uncorrected CEA factor (generation-side CO2 only) — for comparison", "kind": "SENSITIVITY",
         "description": "Shows the size of the corrections: no T&D adjustment, no CH4/N2O, no upstream. Flagged as incomplete accounting.",
         "settings": {"td_loss_option": "NONE_GENERATION_BASIS", "include_non_co2": False, "include_upstream": False, "cell_origin": "DOMESTIC_INDIA"},
         "parameter_overrides": {}, "confidence": "LOW"},
        {"template_id": "TPL-LOW-CARBON-SITE", "name": "Domestic cells + low-carbon site supply (user assumption)", "kind": "ALTERNATIVE",
         "description": "Illustrative user assumption of 0.20 kgCO2e/kWh delivered (e.g. captive solar/wind PPA). Replace with metered supply data.",
         "settings": {"cell_origin": "DOMESTIC_INDIA", "cea_edition": "USER_LOW_CARBON_SITE", "user_low_carbon_factor": 0.20,
                      "user_low_carbon_justification": "Illustrative user assumption: captive solar/wind PPA covering most cell-plant demand; replace with metered supply data."},
         "parameter_overrides": {}, "confidence": "LOW"},
        {"template_id": "TPL-RECYCLED-CONTENT-2031", "name": "Recycled aluminium & steel at 20% (BWMR 2030-31 level, illustrative)", "kind": "ALTERNATIVE",
         "description": "Recycled share of housing/enclosure aluminium and steel set to 20% (illustrative use of the BWMR recycled-content level).",
         "settings": {}, "parameter_overrides": {"recycled_al_share": 0.20, "recycled_steel_share": 0.20}, "confidence": "LOW", "source_ids": ["SRC-BWMR-2022"]},
        {"template_id": "TPL-NATURAL-GRAPHITE", "name": "Natural graphite anode", "kind": "SENSITIVITY", "description": "Anode graphite fully natural (sourcing sensitivity).",
         "settings": {}, "parameter_overrides": {"graphite_synthetic_share": 0.0}, "confidence": "MEDIUM"},
        {"template_id": "TPL-EOL-BWMR-90", "name": "EOL extension — BWMR 2026-27 recovery (90%)", "kind": "ALTERNATIVE",
         "description": "Baseline core plus the separately reported end-of-life extension (avoided burden, net scrap).",
         "settings": {"eol_enabled": True, "eol_recovery_option": "BWMR_2026_27_90"}, "parameter_overrides": {}, "confidence": "LOW", "source_ids": ["SRC-BWMR-2022"]},
        {"template_id": "TPL-RAIL-DOMESTIC", "name": "Domestic legs by rail (no sourced factor — blocked)", "kind": "SENSITIVITY",
         "description": "Demonstrates honest gap handling: no traceable Indian rail freight factor in the register, so rail legs are unresolved and excluded with a warning.",
         "settings": {"domestic_leg_mode": "RAIL"}, "parameter_overrides": {}, "confidence": "LOW"},
    ]


def build_eol() -> dict:
    b = "SRC-BWMR-2022"
    return {
        "convention": "Avoided burden with net-scrap correction (EN 15804 Module D-style). Reported separately; never added to the cradle-to-gate total.",
        "recovery_options": [
            {"option_id": "BWMR_2024_25_70", "label": "BWMR 2024-25 minimum recovery — 70% (dry weight)", "value": sv(b, "ev_recovery_2024_25") / 100, "source_ids": [b]},
            {"option_id": "BWMR_2025_26_80", "label": "BWMR 2025-26 minimum recovery — 80%", "value": sv(b, "ev_recovery_2025_26") / 100, "source_ids": [b]},
            {"option_id": "BWMR_2026_27_90", "label": "BWMR 2026-27 onwards minimum recovery — 90%", "value": sv(b, "ev_recovery_2026_27") / 100, "source_ids": [b]},
        ],
        "process_emissions": {"param_id": "eol_process_fraction", "label": "Recycling process emissions as share of cradle-to-gate GWP",
                              "low": sv("SRC-GUTSCH-LEKER-2024", "recycling_process_adds_low") / 100, "high": sv("SRC-GUTSCH-LEKER-2024", "recycling_process_adds_high") / 100,
                              "source_ids": ["SRC-GUTSCH-LEKER-2024"], "note": "Hydrometallurgy adds 5–10% to GWP (NMC811 study) — applied as a range to both chemistries."},
        "credits": [
            {"material_keys": ["aluminium", "aluminium_foil"], "label": "Aluminium (primary displaced by secondary)",
             "primary_factor_ref": "EF-AL-IAI:primary", "secondary_value": sv("SRC-IVL-C243-2017", "aluminium_secondary_cf"),
             "source_ids": ["SRC-IAI-2023", "SRC-IVL-C243-2017"]},
            {"material_keys": ["steel"], "label": "Steel (BF-BOF displaced by scrap-EAF, CO2 only)",
             "primary_value": sv("SRC-WORLDSTEEL-2025", "co2_bf_bof_2024"), "secondary_value": sv("SRC-WORLDSTEEL-2025", "co2_scrap_eaf_2024"),
             "source_ids": ["SRC-WORLDSTEEL-2025"]},
        ],
        "not_credited": [
            {"material_keys": ["copper_foil", "copper"], "reason": "No open secondary-copper factor in the register — credit not claimed (conservative)."},
            {"material_keys": ["cam_lfp", "cam_nmc811", "graphite"], "reason": "Active-material recovery credits need recycler yield data — not claimed (conservative)."},
            {"material_keys": ["stainless_steel"], "reason": "Global stainless production already ~50% scrap; no route-specific secondary factor."},
        ],
    }


def write(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n")


def main() -> int:
    write(REF / "factors.json", {"library_version": "1.1.0", "factors": build_factors()})
    write(REF / "electricity.json", build_electricity())
    write(REF / "benchmarks.json", {"benchmarks_version": "1.0.0", "benchmarks": build_benchmarks()})
    write(REF / "gwp_ar6.json", build_gwp())
    write(REF / "scenario_templates.json", {"templates": build_templates()})
    write(REF / "eol.json", build_eol())
    write(REF / "case_studies" / "lfp_e2w3w_pack.json", build_lfp())
    write(REF / "case_studies" / "nmc811_e2w3w_pack.json", build_nmc811())
    write(SAMPLES / "powertrain_e2w_synthetic.json", build_powertrain_synthetic())
    print("reference data written")
    return 0


if __name__ == "__main__":
    sys.exit(main())
