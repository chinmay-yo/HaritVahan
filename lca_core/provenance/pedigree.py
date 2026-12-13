"""Pedigree matrix → lognormal uncertainty (ecoinvent v3 approach, Weidema et al. 2013).

The total variance of the underlying normal distribution is the basic uncertainty plus the
additional variance from each pedigree indicator:

    sigma_ln^2 = basic_variance + Σ_indicators V(indicator, score)

GSD = exp(sigma_ln); the 95% interval is [median / GSD^2, median × GSD^2].
"""
from __future__ import annotations

import math

from ..domain.models import Pedigree

PEDIGREE_VERSION = "ecoinvent-v3-pedigree-2013"

# Variance of the underlying normal distribution by indicator and score (1..5).
PEDIGREE_TABLE: dict[str, tuple[float, float, float, float, float]] = {
    "reliability": (0.0, 0.0006, 0.002, 0.008, 0.04),
    "completeness": (0.0, 0.0001, 0.0006, 0.002, 0.008),
    "temporal": (0.0, 0.0002, 0.002, 0.008, 0.04),
    "geographical": (0.0, 0.000025, 0.0001, 0.0006, 0.002),
    "technological": (0.0, 0.0006, 0.008, 0.04, 0.12),
}

# Basic uncertainty (variance of ln) by flow type, ecoinvent v3 defaults.
BASIC_VARIANCE = {
    "MATERIAL": 0.0006,      # demand of semi-finished products / working material
    "COMPONENT": 0.0006,
    "ELECTRICITY": 0.0006,   # demand of electricity
    "HEAT": 0.0006,
    "TRANSPORT": 0.12,       # demand of transport services
    "WASTE": 0.0006,
    "FACTOR": 0.0006,        # aggregated emission factors (documented convention)
}

CRITERIA = {
    "reliability": [
        "Verified data based on measurements",
        "Verified data partly based on assumptions, or non-verified data based on measurements",
        "Non-verified data partly based on qualified estimates",
        "Qualified estimate (e.g. by industrial expert)",
        "Non-qualified estimate",
    ],
    "completeness": [
        "Representative data from all relevant sites over an adequate period",
        "Representative data from >50% of sites over an adequate period",
        "Representative data from only some sites (<<50%) or >50% over shorter periods",
        "Representative data from only one site, or some sites over shorter periods",
        "Representativeness unknown or incomplete data from a smaller number of sites",
    ],
    "temporal": [
        "Less than 3 years of difference to the reference year (2026)",
        "Less than 6 years of difference",
        "Less than 10 years of difference",
        "Less than 15 years of difference",
        "Age unknown or more than 15 years of difference",
    ],
    "geographical": [
        "Data from the area under study (India, or the stated production country)",
        "Average data from a larger area in which the area under study is included",
        "Data from an area with similar production conditions",
        "Data from an area with slightly similar production conditions (global average used for India)",
        "Data from an unknown or distinctly different area",
    ],
    "technological": [
        "Data from enterprises, processes and materials under study",
        "Data from processes and materials under study but from different enterprises",
        "Data from processes and materials under study but from different technology",
        "Data on related processes or materials",
        "Data on related processes on laboratory scale or from different technology",
    ],
}


def pedigree_variance(p: Pedigree, basic_variance: float) -> float:
    if basic_variance < 0:
        raise ValueError("basic_variance must be >= 0")
    total = basic_variance
    for indicator, score in p.scores().items():
        total += PEDIGREE_TABLE[indicator][score - 1]
    return total


def pedigree_sigma(p: Pedigree, basic_variance: float) -> float:
    return math.sqrt(pedigree_variance(p, basic_variance))


def describe(p: Pedigree, basic_variance: float) -> dict:
    var = pedigree_variance(p, basic_variance)
    sigma = math.sqrt(var)
    gsd = math.exp(sigma)
    return {
        "scores": p.scores(),
        "basic_variance": basic_variance,
        "indicator_variances": {k: PEDIGREE_TABLE[k][v - 1] for k, v in p.scores().items()},
        "total_variance": var,
        "sigma_ln": sigma,
        "gsd": gsd,
        "gsd2_95pct": gsd**2,
        "version": PEDIGREE_VERSION,
    }
