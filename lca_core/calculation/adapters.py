"""LcaCalculationAdapter contract (agents.md §4.5).

The native adapter implements the documented relationship GHG = Σ A × EF directly (transparent path,
labelled accurately). A Brightway/openLCA adapter can be added behind the same interface; it is
declared here but unavailable until the dependency and licensed background data are approved.
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any

from ..domain.models import ProductSystem, Scenario
from ..scenarios.resolver import resolve
from .engine import calculate


class AdapterUnavailable(RuntimeError):
    pass


class LcaCalculationAdapter(ABC):
    name: str = "abstract"

    @abstractmethod
    def calculate(self, product_system: ProductSystem, scenario: Scenario, method_version: str) -> dict[str, Any]:
        """Return characterised GHG contributions and calculation metadata."""


class NativeMatrixAdapter(LcaCalculationAdapter):
    """Transparent foreground calculation: background LCI results enter as aggregated factors."""

    name = "native-matrix"

    def calculate(self, product_system: ProductSystem, scenario: Scenario, method_version: str = "IPCC-AR6-GWP100") -> dict[str, Any]:
        if method_version != "IPCC-AR6-GWP100":
            raise ValueError(f"Unsupported method version '{method_version}'")
        return calculate(resolve(product_system, scenario))


class BrightwayAdapter(LcaCalculationAdapter):
    name = "brightway"

    def calculate(self, product_system: ProductSystem, scenario: Scenario, method_version: str = "IPCC-AR6-GWP100") -> dict[str, Any]:
        try:
            import bw2calc  # noqa: F401
        except Exception as exc:  # pragma: no cover - environment dependent
            raise AdapterUnavailable(
                "Brightway is not installed in this build and no licensed background database is configured. "
                "The native adapter is used; see docs/decisions/ADR-0004-calculation-adapter.md."
            ) from exc
        raise AdapterUnavailable("Brightway adapter mapping not implemented in v1.0 (see ADR-0004).")  # pragma: no cover
