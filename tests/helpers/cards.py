"""Car cards used by the tests (ADR-0015). The brand and figures are fictional test fixtures, not claims about real cars."""
from __future__ import annotations

import copy

S1 = {"ref": "S1", "title": "Specifications page", "publisher": "Testmake India", "year": 2026, "url": "https://example.com/specs",
      "kind": "manufacturer"}
S2 = {"ref": "S2", "title": "Road test", "publisher": "Example Motoring", "year": 2026, "kind": "road_test"}


def fig(value, unit, where="Specifications table", source="S1", **kw):
    return {"value": value, "unit": unit, "source": source, "where": where, **kw}


CARDS = {
    "BEV": {"card_version": 1, "powertrain": "BEV", "brand": "Testmake", "model": "Volt One", "variant": "40 kWh", "segment": "Compact SUV",
            "chemistry": "LFP", "tyre_size": "215/60 R16", "sources": [S1, S2],
            "figures": {"kerb_kg": fig(1450, "kg"), "battery_kwh": fig(40, "kWh"), "motor_kw": fig(110, "kW"),
                        "claimed": fig(420, "km", "Range", cycle="MIDC (ARAI)")},
            "real_world": [fig(6.5, "km/kWh", "Efficiency box", "S2", label="Road test"),
                           fig(300, "km", "Range test", "S2", label="Range test")]},
    "HEV": {"card_version": 1, "powertrain": "HEV", "brand": "Testmake", "model": "Hybra", "variant": "", "segment": "Mid-size SUV",
            "chemistry": "Li-ion", "tyre_size": "205/65 R16", "sources": [S1],
            "figures": {"kerb_kg": fig(1290, "kg"), "battery_kwh": fig(0.9, "kWh"), "motor_kw": fig(80, "PS"),
                        "engine": fig(1490, "cc"), "claimed": fig(27.9, "km/l", "Fuel efficiency", cycle="ARAI")},
            "real_world": []},
    "PETROL": {"card_version": 1, "powertrain": "PETROL", "brand": "Testmake", "model": "Zip", "variant": "1.2 MT", "segment": "Hatchback",
               "drivetrain": "standard", "tyre_size": "185/65 R15", "sources": [S1, S2],
               "figures": {"kerb_kg": fig(940, "kg", low=920, high=960), "engine": fig(1.2, "l"),
                           "claimed": fig(22.4, "km/l", "Fuel efficiency", cycle="ARAI")},
               "real_world": [fig(16.1, "km/l", "City and highway average", "S2")]},
    "DIESEL": {"card_version": 1, "powertrain": "DIESEL", "brand": "Testmake", "model": "Trail", "variant": "2.2 AT 4x4", "segment": "SUV",
               "drivetrain": "suv", "tyre_size": "255/65 R18", "sources": [S1],
               "figures": {"kerb_kg": fig(1990, "kg"), "engine": fig(2184, "cc"), "claimed": fig(14.5, "km/l", cycle="ARAI")},
               "real_world": []},
    "CNG": {"card_version": 1, "powertrain": "CNG", "brand": "Testmake", "model": "Gas Van", "variant": "", "segment": "MPV",
            "tyre_size": "185/65 R15", "sources": [S1],
            "figures": {"kerb_kg": fig(1180, "kg"), "engine": fig(1462, "cc"), "claimed": fig(26.1, "km/kg", cycle="ARAI")},
            "real_world": []},
}


def card(powertrain: str = "BEV", **changes) -> dict:
    c = copy.deepcopy(CARDS[powertrain])
    c.update(changes)
    return c
