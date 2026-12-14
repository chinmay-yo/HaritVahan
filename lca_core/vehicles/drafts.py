"""Car cards (ADR-0015): what a person fills in to add a car to the comparison, turned into a vehicles.json-style entry.

A card names the car, lists the documents its figures come from, and gives each figure with its source and where in that
source it appears. Generic parts come from the team's assumptions register exactly as for the curated cars: tyres from the
tyre size, first-fill fluids, the gearbox or driveline, a hybrid's power electronics and its battery mass. The result is
the entry, the value records (source, key, value, unit, where) and the new source records, or a list of problems written
for the person filling in the card. Nothing here touches storage.
"""
from __future__ import annotations

import datetime as dt
import math
import re
from typing import Any

from .. import reference
from .data import register_value

ASSUMPTIONS = "SRC-HV-VEHICLE-ASSUMPTIONS"
CARD_VERSION = 1

POWERTRAINS: dict[str, dict[str, Any]] = {
    "BEV": {"label": "Electric", "fuel_system": None, "fluids": "fluids_ev_kg"},
    "HEV": {"label": "Strong hybrid", "fuel_system": "petrol", "fluids": "fluids_ice_kg", "pgm_key": "pgm_g_hybrid"},
    "PETROL": {"label": "Petrol", "fuel_system": "petrol", "fluids": "fluids_ice_kg"},
    "DIESEL": {"label": "Diesel", "fuel_system": "diesel", "fluids": "fluids_diesel_kg"},
    "CNG": {"label": "CNG", "fuel_system": "cng", "fluids": "fluids_ice_kg"},
}
ALL = tuple(POWERTRAINS)

# What kind of document a figure comes from decides its provenance class (agents.md, ADR-0007 vocabulary).
SOURCE_KINDS: dict[str, dict[str, Any]] = {
    "manufacturer": {"label": "The maker's page or brochure for India", "source_type": "MANUFACTURER_SPECIFICATION",
                     "provenance_class": "INDIAN_PRIMARY", "geography": "IN"},
    "road_test": {"label": "An independent road or mileage test in India", "source_type": "TRADE_PRESS",
                  "provenance_class": "INDIAN_PRIMARY", "geography": "IN"},
    "listing": {"label": "An Indian listing, review site or owner reports", "source_type": "SECONDARY_LISTING",
                "provenance_class": "INDIAN_ADAPTED", "geography": "IN"},
    "overseas": {"label": "An overseas source or a sister model", "source_type": "SECONDARY_LISTING",
                 "provenance_class": "GLOBAL_PROXY", "geography": None},
}

CHEMISTRIES = {"BEV": ["LFP", "NMC"], "HEV": ["NiMH", "Li-ion"]}
DRIVETRAINS = {"standard": "Front-wheel drive with a manual or automatic gearbox", "suv": "SUV driveline, rear- or four-wheel drive"}
DRIVETRAIN_KEY = {"standard": "gearbox_5mt_kg", "suv": "driveline_rwd_suv_kg"}
TYRE_RIMS = (14, 15, 16, 17, 18, 19)
TYRE_RE = re.compile(r"^\s*(\d{3})\s*/\s*(\d{2})\s*Z?R\s*(\d{2})\s*$", re.IGNORECASE)

# Conversions to the unit the model uses; the stored value keeps the unit the source gives.
TO_MODEL = {"kW": ("kW", 1.0), "PS": ("kW", 0.7355), "hp": ("kW", 0.7457), "cc": ("L", 0.001), "l": ("L", 1.0), "kg": ("kg", 1.0),
            "kWh": ("kWh", 1.0), "km": ("km", 1.0), "km/kWh": ("km/kWh", 1.0), "km/l": ("km/l", 1.0), "km/kg": ("km/kg", 1.0)}

CLAIMED_UNIT = {"BEV": "km", "HEV": "km/l", "PETROL": "km/l", "DIESEL": "km/l", "CNG": "km/kg"}
REAL_UNITS = {"BEV": ["km/kWh", "km"], "HEV": ["km/l"], "PETROL": ["km/l"], "DIESEL": ["km/l"], "CNG": ["km/kg"]}
DEFAULT_CYCLE = {"BEV": "MIDC (ARAI)", "HEV": "ARAI", "PETROL": "ARAI", "DIESEL": "ARAI", "CNG": "ARAI"}

# key -> label, powertrains, allowed units, plausible range in the model unit (per powertrain where it differs)
FIGURES: dict[str, dict[str, Any]] = {
    "kerb_kg": {"label": "Kerb weight", "for": ALL, "units": ["kg"], "range": (500, 4000)},
    "battery_kwh": {"label": "Battery capacity", "for": ("BEV", "HEV"), "units": ["kWh"], "range": {"BEV": (10, 150), "HEV": (0.3, 30)}},
    "motor_kw": {"label": "Electric motor power", "for": ("BEV", "HEV"), "units": ["kW", "PS", "hp"], "range": (5, 600)},
    "engine": {"label": "Engine size", "for": ("HEV", "PETROL", "DIESEL", "CNG"), "units": ["cc", "l"], "range": (0.6, 6.0)},
    "claimed": {"label": "Claimed range or mileage", "for": ALL, "units": None,
                "range": {"BEV": (100, 1200), "HEV": (8, 40), "PETROL": (6, 35), "DIESEL": (6, 35), "CNG": (10, 45)}},
}
REAL_RANGE = {"km/kWh": (3, 12), "km/l": (4, 40), "km/kg": (8, 45), "km": (80, 1000)}
MAX_SOURCES = 6
MAX_REAL = 2


class CardError:
    """One problem with a card: which step of the form it belongs to, which field, and what to do."""

    def __init__(self, step: str, field: str, message: str):
        self.step, self.field, self.message = step, field, message

    def as_dict(self) -> dict[str, str]:
        return {"step": self.step, "field": self.field, "message": self.message}


def slug(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return re.sub(r"-{2,}", "-", s)[:60].strip("-") or "car"


def class_for_record(source_type: str | None, geography: str | None) -> str:
    """Provenance class for a figure taken from an existing source record."""
    indian = (geography or "").upper().startswith("IN")
    if indian and source_type in ("MANUFACTURER_SPECIFICATION", "TRADE_PRESS", "GOVERNMENT_STATISTIC", "CORPORATE_DISCLOSURE"):
        return "INDIAN_PRIMARY"
    if indian:
        return "INDIAN_ADAPTED"
    return "GLOBAL_PROXY"


def blank_card(powertrain: str = "BEV") -> dict:
    """An empty card to fill in, offline or in the form."""
    figs: dict[str, Any] = {k: {"value": None, "unit": (FIGURES[k]["units"] or [CLAIMED_UNIT[powertrain]])[0], "source": "S1", "where": ""}
                            for k in FIGURES if powertrain in FIGURES[k]["for"]}
    figs["claimed"]["cycle"] = DEFAULT_CYCLE[powertrain]
    card: dict[str, Any] = {
        "card_version": CARD_VERSION, "powertrain": powertrain, "brand": "", "model": "", "variant": "", "maker": "", "segment": "",
        "sources": [{"ref": "S1", "title": "", "publisher": "", "year": dt.date.today().year, "url": "", "kind": "manufacturer"}],
        "figures": figs,
        "real_world": [],
        "tyre_size": "",
    }
    if powertrain in CHEMISTRIES:
        card["chemistry"] = CHEMISTRIES[powertrain][0]
    if powertrain in ("PETROL", "DIESEL", "CNG"):
        card["drivetrain"] = "standard"
    return card


def template() -> dict:
    """Everything the form needs to ask the right questions for each powertrain."""
    return {
        "card_version": CARD_VERSION,
        "powertrains": [{"id": k, "label": v["label"]} for k, v in POWERTRAINS.items()],
        "source_kinds": [{"id": k, "label": v["label"], "provenance_class": v["provenance_class"]} for k, v in SOURCE_KINDS.items()],
        "figures": [{"key": k, "label": f["label"], "for": list(f["for"]),
                     "units": {pt: (f["units"] or [CLAIMED_UNIT[pt]]) for pt in f["for"]},
                     "range": {pt: list(_range(k, pt)) for pt in f["for"]}} for k, f in FIGURES.items()],
        "real_world_units": REAL_UNITS, "max_real_world": MAX_REAL, "max_sources": MAX_SOURCES,
        "chemistries": CHEMISTRIES, "drivetrains": [{"id": k, "label": v} for k, v in DRIVETRAINS.items()],
        "tyre_rims": list(TYRE_RIMS), "default_cycle": DEFAULT_CYCLE,
        "defaults": "Tyres, first-fill fluids, the gearbox or driveline, a hybrid's power electronics and its battery mass come "
                    "from the team's assumptions register, as for the curated cars.",
        "blank_cards": {pt: blank_card(pt) for pt in POWERTRAINS},
    }


def _range(key: str, pt: str) -> tuple[float, float]:
    r = FIGURES[key]["range"]
    return r[pt] if isinstance(r, dict) else r


def _num(x: Any) -> float | None:
    if isinstance(x, bool) or x is None:
        return None
    if isinstance(x, (int, float)):
        return float(x) if math.isfinite(float(x)) else None
    if isinstance(x, str):
        try:
            v = float(x.replace(",", "").strip())
        except ValueError:
            return None
        return v if math.isfinite(v) else None
    return None


def _text(card: dict, key: str, lo: int, hi: int) -> str:
    v = card.get(key)
    return v.strip() if isinstance(v, str) else ""


def _fmt(v: float) -> str:
    return f"{v:,.0f}" if abs(v) >= 100 else f"{v:g}"


def build(card: Any, *, taken_ids: set[str], taken_names: set[str], known_sources: dict[str, dict],
          today: str | None = None) -> dict:
    """Card -> {"entry", "values", "sources", "warnings"} or {"errors"}. `known_sources` = id -> {source_type, geography, title}
    for every source a card may cite by id (register and earlier user sources); `taken_names` = lower-case "brand model variant"."""
    errs: list[CardError] = []
    warns: list[str] = []
    today = today or dt.date.today().isoformat()
    if not isinstance(card, dict):
        return {"errors": [CardError("car", "card", "The car card must be a JSON object.").as_dict()]}

    # ---- the car
    pt = card.get("powertrain")
    if pt not in POWERTRAINS:
        errs.append(CardError("car", "powertrain", "Choose the powertrain: electric, strong hybrid, petrol, diesel or CNG."))
        return {"errors": [e.as_dict() for e in errs]}
    brand, model, variant = _text(card, "brand", 1, 40), _text(card, "model", 1, 60), _text(card, "variant", 0, 60)
    maker, segment = _text(card, "maker", 0, 80), _text(card, "segment", 0, 80)
    if not 1 <= len(brand) <= 40:
        errs.append(CardError("car", "brand", "Enter the brand, for example Tata (up to 40 characters)."))
    if not 1 <= len(model) <= 60:
        errs.append(CardError("car", "model", "Enter the model, for example Punch EV (up to 60 characters)."))
    if len(variant) > 60 or len(maker) > 80 or len(segment) > 80:
        errs.append(CardError("car", "variant", "Keep the variant under 60 characters and the maker and segment under 80."))
    full = " ".join(x for x in (brand, model, variant) if x)
    if full and full.lower() in taken_names:
        errs.append(CardError("car", "model", f"{full} is already in the comparison. Change the variant to add another version."))
    vid = base = slug(f"{brand} {model} {variant}")
    n = 2
    while vid in taken_ids:
        vid, n = f"{base}-{n}", n + 1

    # ---- sources
    refs: dict[str, dict] = {}
    srcs = card.get("sources")
    if not isinstance(srcs, list) or not srcs:
        errs.append(CardError("sources", "sources", "Add at least one source: the page, brochure or test the figures come from."))
        srcs = []
    if len(srcs) > MAX_SOURCES:
        errs.append(CardError("sources", "sources", f"Use at most {MAX_SOURCES} sources for one car."))
    new_ids: dict[str, str] = {}
    n_new = 0
    for i, s in enumerate(srcs[:MAX_SOURCES]):
        where = f"sources[{i}]"
        if not isinstance(s, dict):
            errs.append(CardError("sources", where, f"Source {i + 1} is not filled in."))
            continue
        ref = str(s.get("ref") or f"S{i + 1}").strip()
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,12}", ref) or ref in refs:
            errs.append(CardError("sources", f"{where}.ref", f"Source {i + 1} needs a short, unique label such as S{i + 1}."))
            continue
        if s.get("existing"):
            sid = str(s["existing"])
            if sid not in known_sources:
                errs.append(CardError("sources", f"{where}.existing", f"Source {ref}: {sid} is not in the source register."))
                continue
            rec = known_sources[sid]
            refs[ref] = {"source_id": sid, "provenance_class": class_for_record(rec.get("source_type"), rec.get("geography")),
                         "title": rec.get("title", sid), "new": False}
            continue
        title, publisher = _text(s, "title", 3, 200), _text(s, "publisher", 2, 120)
        url = _text(s, "url", 0, 500)
        year = _num(s.get("year"))
        kind = s.get("kind")
        bad = []
        if not 3 <= len(title) <= 200:
            bad.append("a title")
        if not 2 <= len(publisher) <= 120:
            bad.append("who published it")
        if year is None or not 1990 <= year <= 2100 or year != int(year):
            bad.append("the year")
        if kind not in SOURCE_KINDS:
            bad.append("what kind of document it is")
        if bad:
            errs.append(CardError("sources", where, f"Source {ref}: add {', '.join(bad[:-1]) + ' and ' + bad[-1] if len(bad) > 1 else bad[0]}."))
            continue
        if url and (not re.match(r"^https?://\S+$", url) or len(url) > 500):
            errs.append(CardError("sources", f"{where}.url", f"Source {ref}: the link must start with http:// or https://."))
            continue
        n_new += 1
        sid = f"SRC-USER-{vid.upper()}-{n_new}"
        while sid in known_sources:
            n_new += 1
            sid = f"SRC-USER-{vid.upper()}-{n_new}"
        new_ids[ref] = sid
        k = SOURCE_KINDS[kind]
        refs[ref] = {"source_id": sid, "provenance_class": k["provenance_class"], "title": title, "new": True,
                     "record": {"source_id": sid, "title": title, "publisher": publisher, "year": int(year), "source_type": k["source_type"],
                                "url": url or None, "access_method": "PUBLIC_WEB" if url else "DOCUMENT",
                                "licence": "Publisher copyright: figures cited with attribution, no text reproduced",
                                "redistribution_allowed": False, "allowed_use": "Cite the listed figures with attribution.",
                                "attribution": f"{publisher} ({int(year)})", "retrieved_at": today, "geography": k["geography"],
                                "technology": f"{full} ({POWERTRAINS[pt]['label'].lower()})", "status": "PENDING_APPROVAL",
                                "reliability_note": "Added with a car through the workbench; awaiting review.", "values_used": []}}

    # ---- figures
    values: list[dict] = []
    used_refs: set[str] = set()
    key_base = vid.replace("-", "_")
    figs = card.get("figures") if isinstance(card.get("figures"), dict) else {}

    def figure(key: str, label: str, units: list[str], lo: float, hi: float, step: str = "figures", field: str | None = None,
               spec: Any = None) -> dict | None:
        field = field or f"figures.{key}"
        f = spec if spec is not None else figs.get(key)
        if not isinstance(f, dict):
            errs.append(CardError(step, field, f"{label}: enter the figure, its source and where in the source it appears."))
            return None
        val, unit = _num(f.get("value")), f.get("unit") or units[0]
        ref = str(f.get("source") or "").strip()
        where = f.get("where").strip() if isinstance(f.get("where"), str) else ""
        problems = []
        if val is None:
            problems.append("enter it as a number")
        if unit not in units:
            problems.append(f"give it in {' or '.join(units)}")
        if ref not in refs:
            problems.append("pick its source")
        if not 2 <= len(where) <= 160:
            problems.append("say where in the source it appears (for example 'Specifications table')")
        if problems:
            errs.append(CardError(step, field, f"{label}: {'; '.join(problems)}."))
            return None
        model_unit, k = TO_MODEL.get(unit, (unit, 1.0))
        conv = val * k
        if not lo <= conv <= hi:
            errs.append(CardError(step, field, f"{label}: {_fmt(val)} {unit} is outside the plausible range of {_fmt(lo)} to {_fmt(hi)} {model_unit}."))
            return None
        used_refs.add(ref)
        src = refs[ref]
        key_name = f"{key_base}_{key}"
        values.append({"source_id": src["source_id"], "key": key_name, "value": val, "unit": unit, "locator": where[:160]})
        rec: dict[str, Any] = {"source": src["source_id"], "key": key_name, "label": label, "provenance_class": src["provenance_class"],
                               "data_status": "SOURCED"}
        if k != 1.0:
            rec["scale"] = k
            rec["note"] = f"{_fmt(val)} {unit} converted to {model_unit}."
        rec["_value"] = conv
        rec["_unit"] = unit
        return rec

    def clean(r: dict | None) -> dict | None:
        return None if r is None else {k: v for k, v in r.items() if not k.startswith("_")}

    kwh = motor = None
    entry: dict[str, Any] = {"vehicle_id": vid, "brand": brand, "maker": maker or brand, "model": model, "variant": variant,
                             "powertrain": pt, "segment": segment or "Not stated"}
    kerb = figure("kerb_kg", "Kerb weight", ["kg"], *_range("kerb_kg", pt))
    if kerb:
        kspec = figs.get("kerb_kg") or {}
        lo_v, hi_v = _num(kspec.get("low")), _num(kspec.get("high"))
        kerb_rec = clean(kerb)
        if lo_v is not None or hi_v is not None:
            if lo_v is None or hi_v is None or not lo_v <= kerb["_value"] <= hi_v:
                errs.append(CardError("figures", "figures.kerb_kg.low", "Kerb weight range: give both ends, with the figure between them."))
            elif lo_v < 0.85 * kerb["_value"] or hi_v > 1.15 * kerb["_value"]:
                errs.append(CardError("figures", "figures.kerb_kg.low",
                                      "Kerb weight range: keep both ends within 15% of the figure (variants that far apart are different cars)."))
            else:
                for end, v in (("low", lo_v), ("high", hi_v)):
                    key_name = f"{key_base}_kerb_kg_{end}"
                    values.append({"source_id": kerb["source"], "key": key_name, "value": v, "unit": "kg", "locator": values[-1]["locator"]})
                    kerb_rec[end] = {"source": kerb["source"], "key": key_name}
        else:
            kerb_rec["low"] = {"value": round(kerb["_value"] * 0.95, 1), "literal": True}
            kerb_rec["high"] = {"value": round(kerb["_value"] * 1.05, 1), "literal": True}
            kerb_rec["note"] = "Range of 5% either side is a screening assumption (no range was given)."
        entry["kerb_kg"] = kerb_rec

    if pt in ("BEV", "HEV"):
        chem = card.get("chemistry")
        if chem not in CHEMISTRIES[pt]:
            errs.append(CardError("figures", "chemistry", f"Battery chemistry: choose {' or '.join(CHEMISTRIES[pt])}."))
        kwh = figure("battery_kwh", "Battery capacity", ["kWh"], *_range("battery_kwh", pt))
        motor = figure("motor_kw", "Electric motor power", ["kW", "PS", "hp"], *_range("motor_kw", pt))
        if kwh:
            bat: dict[str, Any] = {"chemistry": chem if chem in CHEMISTRIES[pt] else CHEMISTRIES[pt][0], "kwh": clean(kwh),
                                   "chemistry_note": "Chemistry stated by the person who added the car."}
            if pt == "HEV":
                if chem == "NiMH":
                    ref_kwh = register_value("SRC-AUTOCAR-HYCROSS", "hycross_nimh_kwh").value
                    bat["mass_kg"] = {"source": ASSUMPTIONS, "key": "nimh_pack_kg", "scale": round(kwh["_value"] / ref_kwh, 6),
                                      "note": f"Scaled from the Innova Hycross's {ref_kwh:g} kWh NiMH pack by capacity."}
                else:
                    ref_kwh = register_value("SRC-AUTOCAR-HYRYDER-BATTERY", "hyryder_battery_kwh").value
                    bat["mass_kg"] = {"source": ASSUMPTIONS, "key": "hev_li_pack_kg", "scale": round(kwh["_value"] / ref_kwh, 6),
                                      "note": f"Scaled from the Hyryder's {ref_kwh:g} kWh Li-ion pack by capacity."}
            entry["battery"] = bat
        if motor:
            entry["motor_kw"] = clean(motor)
            if pt == "HEV":
                entry["pcu_kg"] = {"source": ASSUMPTIONS, "key": "pcu_kg_small" if motor["_value"] < 70 else "pcu_kg_large"}
    if pt != "BEV":
        eng = figure("engine", "Engine size", ["cc", "l"], *_range("engine", pt))
        if eng:
            entry["engine_l"] = clean(eng)
        entry["fuel_system"] = POWERTRAINS[pt]["fuel_system"]
        if POWERTRAINS[pt].get("pgm_key"):
            entry["pgm_key"] = POWERTRAINS[pt]["pgm_key"]
    if pt in ("PETROL", "DIESEL", "CNG"):
        dtr = card.get("drivetrain") or "standard"
        if dtr not in DRIVETRAINS:
            errs.append(CardError("figures", "drivetrain", "Drivetrain: choose front-wheel drive or an SUV driveline."))
            dtr = "standard"
        entry["gearbox_kg"] = {"source": ASSUMPTIONS, "key": DRIVETRAIN_KEY[dtr]}

    claimed = figure("claimed", "Claimed range or mileage", [CLAIMED_UNIT[pt]], *_range("claimed", pt))
    if claimed:
        cyc = figs.get("claimed", {}).get("cycle") if isinstance(figs.get("claimed"), dict) else None
        entry["claimed"] = {**clean(claimed), "cycle": (cyc.strip()[:40] if isinstance(cyc, str) and cyc.strip() else DEFAULT_CYCLE[pt])}

    # ---- real-world figures: the mean of up to two measurements, or the peer-ratio estimate when there is none
    reals = card.get("real_world") if isinstance(card.get("real_world"), list) else []
    if len(reals) > MAX_REAL:
        errs.append(CardError("figures", "real_world", f"Give at most {MAX_REAL} real-world figures."))
    rw_recs = []
    for i, r in enumerate(reals[:MAX_REAL]):
        unit = ((r.get("unit") if isinstance(r, dict) else None) or REAL_UNITS[pt][0])
        lo, hi = REAL_RANGE.get(unit, (0.0, math.inf))
        rec = figure(f"rw{i + 1}", f"Real-world figure {i + 1}", REAL_UNITS[pt], lo, hi, field=f"real_world[{i}]", spec=r)
        if rec:
            label = (r.get("label") or "").strip()[:60] if isinstance(r.get("label"), str) else ""
            out = clean(rec)
            out.pop("provenance_class", None)
            out.pop("data_status", None)
            if rec["_unit"] == "km":
                out["per"] = "battery_kwh"
            out["label"] = label or ("Independent test" if i == 0 else "Second figure")
            per_unit = rec["_value"] / (kwh["_value"] if (pt == "BEV" and rec["_unit"] == "km" and kwh) else 1.0)
            rw_recs.append((out, per_unit, refs[str(r.get("source")).strip()]["provenance_class"]))
    if claimed and not errs:
        if rw_recs:
            order = sorted(rw_recs, key=lambda x: x[1])
            central = rw_recs[0][0] if len(rw_recs) == 1 else {"mean": [x[0] for x in rw_recs]}
            rw: dict[str, Any] = {"central": central, "provenance_class": _weakest([x[2] for x in rw_recs]), "data_status": "SOURCED"}
            if len(rw_recs) == 2:
                rw["low"], rw["high"] = order[0][0], order[-1][0]
            else:
                rw["note"] = "One measurement; the model uses 10% either side as its range."
            mean_rw = sum(x[1] for x in rw_recs) / len(rw_recs)
            claimed_eff = claimed["_value"] / kwh["_value"] if pt == "BEV" else claimed["_value"]
            if mean_rw > claimed_eff:
                warns.append("The real-world figure is better than the claimed one. That is unusual: check the units and the source.")
        else:
            rw = {"central": {"peer_ratio": clean(claimed), "label": "Claimed figure divided by the other cars' average claimed-to-real ratio"},
                  "provenance_class": "INDIAN_ADAPTED" if claimed["provenance_class"] != "GLOBAL_PROXY" else "GLOBAL_PROXY",
                  "data_status": "ASSUMPTION", "note": "No real-world figure was given."}
            if pt != "BEV":
                rw["central"]["basis"] = "per_unit"
            warns.append("No real-world figure was given, so the claimed figure is divided by the average gap between claimed and "
                         "real-world figures measured on the other " + ("electric cars." if pt == "BEV" else "hybrid and combustion cars."))
        entry["real_world"] = rw

    # ---- tyres and fluids from the assumptions register
    tyre = _text(card, "tyre_size", 0, 20)
    m = TYRE_RE.match(tyre)
    if not m:
        errs.append(CardError("figures", "tyre_size", "Tyre size: write it as on the spec sheet, for example 215/60 R16."))
    elif int(m.group(3)) not in TYRE_RIMS:
        errs.append(CardError("figures", "tyre_size", f"Tyre size: wheels from {TYRE_RIMS[0]} to {TYRE_RIMS[-1]} inches are supported."))
    else:
        entry["tyre"] = {"size": f"{m.group(1)}/{m.group(2)} R{m.group(3)}", "kg": {"source": ASSUMPTIONS, "key": f"tyre_kg_{m.group(3)}in"}}
    entry["fluids"] = {"source": ASSUMPTIONS, "key": POWERTRAINS[pt]["fluids"]}

    # ---- why the car is here (optional sales figure)
    sel = card.get("selection") if isinstance(card.get("selection"), dict) else None
    label = (sel or {}).get("label")
    label = label.strip()[:80] if isinstance(label, str) and label.strip() else f"Added in the workbench on {today}"
    entry["selection"] = {"label": label}
    if sel and sel.get("value") not in (None, ""):
        s_rec = figure("sales", "Sales figure", ["units"], 1, 10_000_000, step="car", field="selection", spec={**sel, "unit": "units"})
        if s_rec:
            entry["selection"].update({"source": s_rec["source"], "key": s_rec["key"]})
    entry["added"] = {"at": today, "via": "workbench", "card_version": CARD_VERSION}

    for ref, src in refs.items():
        if src["new"] and ref not in used_refs:
            warns.append(f"Source {ref} ({src['title']}) is not cited by any figure, so it will not be stored.")
    if errs:
        return {"errors": [e.as_dict() for e in errs], "warnings": warns}
    sources = []
    for ref, src in refs.items():
        if src["new"] and ref in used_refs:
            rec = dict(src["record"])
            rec["values_used"] = [{"key": v["key"], "value": v["value"], "unit": v["unit"], "locator": v["locator"]}
                                  for v in values if v["source_id"] == src["source_id"]]
            sources.append(rec)
    return {"entry": entry, "values": values, "sources": sources, "warnings": warns, "vehicle_id": vid, "name": f"{brand} {model}"}


def _weakest(classes: list[str]) -> str:
    order = ["GLOBAL_PROXY", "INDIAN_ADAPTED", "INDIAN_PRIMARY"]
    return min(classes, key=order.index) if classes else "GLOBAL_PROXY"


def known_register_sources() -> dict[str, dict]:
    return {sid: {"source_type": rec.source_type, "geography": rec.geography, "title": rec.title}
            for sid, rec in reference.sources().items()}
