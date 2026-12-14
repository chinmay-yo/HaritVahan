"""Cars module: screening cradle-to-grave comparison of popular Indian cars (ADR-0014).

Separate from the core cradle-to-gate pack and powertrain studies: it reuses the workbench's electricity model and
pack results but never changes a study, and every figure is labelled a screening estimate from public specifications.
"""
from .data import Value, VehicleDataError  # noqa: F401
from .model import (GRIDS, VehicleModelError, breakeven_km, central_parameters, check_lifetime, compare, cumulative_curve,  # noqa: F401
                    end_of_life, evaluate, fleet, list_vehicles, make_extra, monte_carlo, parse_extra, preview, vehicle,
                    vehicle_detail, vehicles)
from .network import build_vehicle_network  # noqa: F401


def network(vehicle_id: str, grid: str = "today", lifetime_km: float = 150_000, extra: str = "") -> dict:
    L = check_lifetime(lifetime_km)
    if grid not in GRIDS:
        raise VehicleModelError(f"grid must be one of {', '.join(GRIDS)}")
    return build_vehicle_network(vehicle(vehicle_id, extra), grid, L, extra)


def clear_caches() -> None:
    from . import data, model
    data.clear()
    model.clear_caches()
