"""HaritVahan LCA core — India-adjusted battery & electric-powertrain LCA domain.

The package is framework-independent: it never imports web frameworks, UI code or
provider SDKs (agents.md §4.3). Every number it produces is traceable to an exchange,
a factor component, a parameter and a source record.
"""

ENGINE_NAME = "haritvahan-native-engine"
ENGINE_VERSION = "1.0.0"
METHOD_ID = "IPCC-AR6-GWP100"
METHOD_LABEL = "GWP100, IPCC AR6 WG1 Table 7.15 (CO2 = 1; CH4 fossil = 29.8; CH4 non-fossil = 27.0; N2O = 273)"
PEDIGREE_VERSION = "ecoinvent-v3-pedigree-2013 (Weidema et al. 2013)"
SCHEMA_VERSION = "1.0.0"

__all__ = [
    "ENGINE_NAME",
    "ENGINE_VERSION",
    "METHOD_ID",
    "METHOD_LABEL",
    "PEDIGREE_VERSION",
    "SCHEMA_VERSION",
]
