from __future__ import annotations

from enum import Enum


class ProvenanceClass(str, Enum):
    """Origin/adaptation label for an exchange (abstract §4.3). Describes origin, not correctness."""

    INDIAN_PRIMARY = "INDIAN_PRIMARY"
    INDIAN_ADAPTED = "INDIAN_ADAPTED"
    GLOBAL_PROXY = "GLOBAL_PROXY"


# Ordering used when combining an exchange class with a factor-component class:
# the effective class is the *least* India-specific of the two.
PROVENANCE_RANK = {
    ProvenanceClass.INDIAN_PRIMARY: 0,
    ProvenanceClass.INDIAN_ADAPTED: 1,
    ProvenanceClass.GLOBAL_PROXY: 2,
}


class DataStatus(str, Enum):
    SOURCED = "SOURCED"          # traceable to a cited source (incl. documented transformations)
    ASSUMPTION = "ASSUMPTION"    # stated modelling assumption with owner and range
    SYNTHETIC = "SYNTHETIC"      # demo/test value — never presented as observed data
    UNRESOLVED = "UNRESOLVED"    # missing — excluded from totals with an explicit warning (never zero)


class Stage(str, Enum):
    RAW_MATERIAL_EXTRACTION = "RAW_MATERIAL_EXTRACTION"
    MATERIAL_PROCESSING = "MATERIAL_PROCESSING"
    CELL_COMPONENT_MANUFACTURE = "CELL_COMPONENT_MANUFACTURE"
    PACK_POWERTRAIN_ASSEMBLY = "PACK_POWERTRAIN_ASSEMBLY"
    INBOUND_LOGISTICS = "INBOUND_LOGISTICS"
    USE_PHASE = "USE_PHASE"
    MAINTENANCE = "MAINTENANCE"
    END_OF_LIFE = "END_OF_LIFE"


CORE_STAGES = (
    Stage.RAW_MATERIAL_EXTRACTION,
    Stage.MATERIAL_PROCESSING,
    Stage.CELL_COMPONENT_MANUFACTURE,
    Stage.PACK_POWERTRAIN_ASSEMBLY,
    Stage.INBOUND_LOGISTICS,
)
EXTENSION_STAGES = (Stage.USE_PHASE, Stage.MAINTENANCE, Stage.END_OF_LIFE)

STAGE_LABELS = {
    Stage.RAW_MATERIAL_EXTRACTION: "Raw-material extraction",
    Stage.MATERIAL_PROCESSING: "Material processing",
    Stage.CELL_COMPONENT_MANUFACTURE: "Cell / component manufacture",
    Stage.PACK_POWERTRAIN_ASSEMBLY: "Pack / powertrain assembly",
    Stage.INBOUND_LOGISTICS: "Inbound logistics to factory gate",
    Stage.USE_PHASE: "Use phase (outside core)",
    Stage.MAINTENANCE: "Maintenance (outside core)",
    Stage.END_OF_LIFE: "End-of-life (separate extension)",
}


class ProductSystemType(str, Enum):
    BATTERY_PACK = "BATTERY_PACK"
    ELECTRIC_POWERTRAIN = "ELECTRIC_POWERTRAIN"


class FlowCategory(str, Enum):
    MATERIAL = "MATERIAL"
    COMPONENT = "COMPONENT"
    ELECTRICITY = "ELECTRICITY"
    HEAT = "HEAT"
    TRANSPORT = "TRANSPORT"
    WASTE = "WASTE"


class ScopeLevel(str, Enum):
    CELL = "CELL"
    PACK = "PACK"
    POWERTRAIN = "POWERTRAIN"
    LOGISTICS = "LOGISTICS"


class Gas(str, Enum):
    CO2 = "CO2"
    CH4_FOSSIL = "CH4_FOSSIL"
    CH4_NON_FOSSIL = "CH4_NON_FOSSIL"
    N2O = "N2O"
    CO2E = "CO2E"  # aggregated, already characterised by the source (basis recorded)


class DistributionKind(str, Enum):
    FIXED = "FIXED"
    LOGNORMAL_PEDIGREE = "LOGNORMAL_PEDIGREE"
    LOGNORMAL = "LOGNORMAL"
    NORMAL = "NORMAL"
    UNIFORM = "UNIFORM"
    TRIANGULAR = "TRIANGULAR"
    NOT_QUANTIFIED = "NOT_QUANTIFIED"


class ExclusionType(str, Enum):
    CUT_OFF = "CUT_OFF"          # abstract §4.1: <~1% of mass AND GHG, evidence required
    DESIGN = "DESIGN"            # representative-system choice (documented, reviewer-visible)
    BOUNDARY = "BOUNDARY"        # outside the declared boundary


class CheckStatus(str, Enum):
    PASS = "PASS"
    WARN = "WARN"
    FAIL = "FAIL"
    INFO = "INFO"
