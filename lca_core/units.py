"""Explicit, tested unit handling.

Rules (features.md P0.7 / agents.md §8.2):
* Values are never silently converted between incompatible dimensions.
* tCO2/MWh -> kgCO2/kWh is a factor of exactly 1 (not 1,000) — tested.
* Container transport (TEU-km) is NOT convertible to tonne-km by a unit rule; it needs an
  explicit, documented cargo-load parameter and is handled by the scenario resolver.
* Energy (kWh) and power (kW) are different dimensions; capacity (kWh) is never mixed with power.
"""
from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache


class UnitError(ValueError):
    """Raised for unknown units or incompatible dimensions."""


@dataclass(frozen=True)
class UnitDef:
    symbol: str
    dimension: str
    to_base: float  # multiply a value in this unit by to_base to get the base unit
    gas: str | None = None  # for emission-mass units


# Base units: mass=kg, energy=kWh, distance=km, transport=tkm, container=TEU-km,
# power=kW, count=item, fraction=1, emission mass = kg of the named gas.
_UNITS: dict[str, UnitDef] = {}


def _add(symbol: str, dimension: str, to_base: float, gas: str | None = None, aliases: tuple[str, ...] = ()) -> None:
    d = UnitDef(symbol, dimension, to_base, gas)
    _UNITS[symbol] = d
    for a in aliases:
        _UNITS[a] = d


# mass
_add("kg", "mass", 1.0)
_add("g", "mass", 1e-3)
_add("mg", "mass", 1e-6)
_add("t", "mass", 1e3, aliases=("tonne", "metric_ton"))
# energy
_add("kWh", "energy", 1.0, aliases=("kWh_cell", "kWh_pack", "kWh_prod"))
_add("Wh", "energy", 1e-3)
_add("MWh", "energy", 1e3)
_add("GWh", "energy", 1e6)
_add("MJ", "energy", 1.0 / 3.6)
_add("GJ", "energy", 1000.0 / 3.6)
_add("TJ", "energy", 1e6 / 3.6)
_add("kJ", "energy", 1.0 / 3600.0)
# power (kept distinct from energy on purpose)
_add("kW", "power", 1.0)
_add("W", "power", 1e-3)
_add("MW", "power", 1e3)
# distance
_add("km", "distance", 1.0)
_add("m", "distance", 1e-3)
# transport work
_add("tkm", "transport", 1.0, aliases=("t*km", "tonne-km"))
_add("kgkm", "transport", 1e-3, aliases=("kg*km",))
_add("TEU-km", "container_transport", 1.0)
_add("vkm", "vehicle_distance", 1.0, aliases=("vehicle-km",))
# counts / items
_add("item", "count", 1.0, aliases=("unit", "piece", "powertrain", "cell", "pack"))
_add("TEU", "container", 1.0)
# fractions
_add("fraction", "fraction", 1.0, aliases=("1",))
_add("%", "fraction", 0.01, aliases=("percent",))
# emission masses (gas-tagged)
for gas in ("CO2e", "CO2", "CH4", "N2O"):
    _add(f"kg{gas}", "emission", 1.0, gas=gas)
    _add(f"g{gas}", "emission", 1e-3, gas=gas)
    _add(f"t{gas}", "emission", 1e3, gas=gas)
    _add(f"Mt{gas}", "emission", 1e9, gas=gas)


def unit(symbol: str) -> UnitDef:
    try:
        return _UNITS[symbol]
    except KeyError as exc:
        raise UnitError(f"Unknown unit '{symbol}'") from exc


def is_known(symbol: str) -> bool:
    return symbol in _UNITS


def dimension(symbol: str) -> str:
    return unit(symbol).dimension


def convert(value: float, from_unit: str, to_unit: str) -> float:
    """Convert a scalar between two units of the same dimension (and same gas for emissions)."""
    a, b = unit(from_unit), unit(to_unit)
    if a.dimension != b.dimension:
        raise UnitError(f"Incompatible dimensions: '{from_unit}' ({a.dimension}) -> '{to_unit}' ({b.dimension})")
    if a.dimension == "emission" and a.gas != b.gas:
        raise UnitError(f"Cannot convert between gases: '{from_unit}' -> '{to_unit}' (characterise with a GWP instead)")
    return value * a.to_base / b.to_base


@dataclass(frozen=True)
class CompoundUnit:
    numerator: str
    denominator: str

    @property
    def symbol(self) -> str:
        return f"{self.numerator}/{self.denominator}"


@lru_cache(maxsize=512)
def parse_compound(symbol: str) -> CompoundUnit:
    """Parse 'num/den' (single slash). Both parts must be registered units."""
    if symbol.count("/") != 1:
        raise UnitError(f"Compound unit must have exactly one '/': '{symbol}'")
    num, den = (s.strip() for s in symbol.split("/"))
    unit(num)
    unit(den)
    return CompoundUnit(num, den)


def convert_compound(value: float, from_symbol: str, to_symbol: str) -> float:
    """Convert a rate such as tCO2/MWh -> kgCO2/kWh. Both parts must be dimensionally compatible."""
    f, t = parse_compound(from_symbol), parse_compound(to_symbol)
    num = convert(1.0, f.numerator, t.numerator)
    den = convert(1.0, f.denominator, t.denominator)
    return value * num / den


def factor_gas(symbol: str) -> str | None:
    """Return the gas tag of a factor's numerator, e.g. 'kgCO2e/kg' -> 'CO2e'."""
    return unit(parse_compound(symbol).numerator).gas


def canonical_quantity_unit(symbol: str) -> str:
    """Canonical (base) unit for a quantity unit."""
    dim = dimension(symbol)
    return {
        "mass": "kg",
        "energy": "kWh",
        "distance": "km",
        "transport": "tkm",
        "container_transport": "TEU-km",
        "vehicle_distance": "vkm",
        "count": "item",
        "fraction": "fraction",
        "power": "kW",
        "container": "TEU",
    }.get(dim, symbol)


def to_canonical(value: float, symbol: str) -> tuple[float, str]:
    target = canonical_quantity_unit(symbol)
    return convert(value, symbol, target), target


def check_factor_applies(quantity_unit: str, factor_unit: str) -> None:
    """Raise if a factor's denominator is not dimensionally compatible with the exchange quantity unit."""
    den = parse_compound(factor_unit).denominator
    if dimension(den) != dimension(quantity_unit):
        raise UnitError(
            f"Factor unit '{factor_unit}' (per {dimension(den)}) cannot be applied to a quantity in "
            f"'{quantity_unit}' ({dimension(quantity_unit)})"
        )
