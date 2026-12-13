"""Mandatory scientific test 1: unit conversions preserve physical quantities and reject incompatible dimensions."""
import pytest

from lca_core import units as U


def test_grid_factor_tco2_per_mwh_equals_kgco2_per_kwh():
    # 0.675 tCO2/MWh must be 0.675 kgCO2/kWh — not multiplied or divided by 1,000.
    assert U.convert_compound(0.675, "tCO2/MWh", "kgCO2/kWh") == pytest.approx(0.675, rel=0, abs=1e-15)
    assert U.convert_compound(0.675, "tCO2/MWh", "gCO2/kWh") == pytest.approx(675.0)
    assert U.convert_compound(1.0, "kgCO2/kWh", "tCO2/MWh") == pytest.approx(1.0)


@pytest.mark.parametrize("v,src,dst,expected", [
    (1000, "g", "kg", 1.0), (2.5, "t", "kg", 2500.0), (3.6, "MJ", "kWh", 1.0), (1, "MWh", "kWh", 1000.0),
    (1, "TJ", "MJ", 1e6), (500, "kgkm", "tkm", 0.5), (17.7, "%", "fraction", 0.177),
])
def test_conversions_preserve_quantity(v, src, dst, expected):
    assert U.convert(v, src, dst) == pytest.approx(expected)


@pytest.mark.parametrize("src,dst", [("kWh", "kW"), ("kg", "kWh"), ("TEU-km", "tkm"), ("vkm", "tkm"), ("km", "tkm")])
def test_incompatible_dimensions_raise(src, dst):
    with pytest.raises(U.UnitError):
        U.convert(1.0, src, dst)


def test_gas_masses_are_not_interconvertible():
    with pytest.raises(U.UnitError):
        U.convert(1.0, "kgCH4", "kgCO2e")


def test_unknown_unit_raises():
    with pytest.raises(U.UnitError):
        U.unit("furlong")


def test_factor_must_apply_to_quantity_dimension():
    U.check_factor_applies("kg", "kgCO2e/kg")
    U.check_factor_applies("kWh", "kgCO2/kWh")
    U.check_factor_applies("tkm", "kgCO2e/tkm")
    with pytest.raises(U.UnitError):
        U.check_factor_applies("kWh", "kgCO2e/kg")
    with pytest.raises(U.UnitError):
        U.check_factor_applies("kg", "kgCO2e/tkm")


def test_battery_capacity_and_power_never_mix():
    assert U.dimension("kWh") == "energy"
    assert U.dimension("kW") == "power"
