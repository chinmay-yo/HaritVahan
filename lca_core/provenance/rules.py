"""Provenance classification rules (abstract §4.3, Fig. 5; features.md P0.5).

Decision tree for each inventory exchange:
  1. Is there a traceable Indian measurement or dataset?            → INDIAN_PRIMARY
  2. Else, can a global/secondary value be adjusted with a documented
     Indian parameter?                                              → INDIAN_ADAPTED
  3. Else                                                           → GLOBAL_PROXY (flagged; first target for Indian data)

Classes describe origin, not correctness. A class is never assigned silently.
"""
from __future__ import annotations

from dataclasses import dataclass

from ..domain.enums import PROVENANCE_RANK, DataStatus, ProvenanceClass
from ..domain.models import Exchange

PROVENANCE_DEFINITIONS = {
    ProvenanceClass.INDIAN_PRIMARY: {
        "label": "Indian Primary",
        "short": "IP",
        "definition": "A traceable Indian measurement or dataset directly supports the exchange.",
        "requirements": "Indian source for both the quantity and the factor; no global substitution.",
    },
    ProvenanceClass.INDIAN_ADAPTED: {
        "label": "Indian Adapted",
        "short": "IA",
        "definition": "A secondary/global value adjusted using a documented Indian-specific parameter.",
        "requirements": "Adaptation method, Indian parameter(s), equation and references recorded; original value retained.",
    },
    ProvenanceClass.GLOBAL_PROXY: {
        "label": "Global Proxy",
        "short": "GP",
        "definition": "A global value used because a defensible Indian replacement is not available.",
        "requirements": "Reason for no Indian replacement and the future data target recorded.",
    },
}


@dataclass
class ProvenanceIssue:
    exchange_id: str
    severity: str  # FAIL | WARN
    code: str
    message: str


def combine_classes(exchange_class: ProvenanceClass, component_class: ProvenanceClass | None) -> ProvenanceClass:
    """Effective class of a factor component used inside an exchange: the least India-specific."""
    if component_class is None:
        return exchange_class
    return max((exchange_class, component_class), key=lambda c: PROVENANCE_RANK[c])


def suggest_class(has_indian_measurement: bool, has_indian_adjustment_parameter: bool) -> ProvenanceClass:
    if has_indian_measurement:
        return ProvenanceClass.INDIAN_PRIMARY
    if has_indian_adjustment_parameter:
        return ProvenanceClass.INDIAN_ADAPTED
    return ProvenanceClass.GLOBAL_PROXY


def default_geographical_score(cls: ProvenanceClass, process_location: str, data_geography: str | None) -> int:
    """The class feeds the geographical pedigree score (abstract §3) for India-located processes.

    For processes located outside India by scenario definition (e.g. imported cells), the score
    compares the data geography with the stated production country instead.
    """
    loc = (process_location or "").upper()
    data = (data_geography or "").upper()
    if loc.startswith("IN"):
        return {ProvenanceClass.INDIAN_PRIMARY: 1, ProvenanceClass.INDIAN_ADAPTED: 2}.get(
            cls, 4 if data in ("GLO", "ROW", "") else 5
        )
    if data and loc and data.split("-")[0] == loc.split("-")[0]:
        return 1
    return 4 if data in ("GLO", "ROW", "") else 5


def validate_exchange_provenance(e: Exchange) -> list[ProvenanceIssue]:
    """Rules enforced on every exchange (features.md P0.5 acceptance criteria)."""
    issues: list[ProvenanceIssue] = []
    if e.data_status == DataStatus.UNRESOLVED:
        # Explicit unresolved-data status is permitted, but must carry a reason (limitations).
        if not e.limitations:
            issues.append(ProvenanceIssue(e.exchange_id, "FAIL", "UNRESOLVED_NO_REASON",
                                          "Unresolved exchange must document why data is missing."))
        return issues
    if e.provenance_class is None:
        issues.append(ProvenanceIssue(e.exchange_id, "FAIL", "MISSING_CLASS",
                                      "Every exchange needs a provenance class or an explicit UNRESOLVED status."))
        return issues
    if not e.source_ids:
        issues.append(ProvenanceIssue(e.exchange_id, "FAIL", "MISSING_SOURCE", "Exchange has no source record."))
    if e.provenance_class == ProvenanceClass.INDIAN_ADAPTED:
        a = e.adaptation
        if a is None or not a.method or not a.references:
            issues.append(ProvenanceIssue(e.exchange_id, "FAIL", "ADAPTED_WITHOUT_NOTE",
                                          "Indian Adapted requires an adaptation method and at least one reference."))
    if e.provenance_class == ProvenanceClass.GLOBAL_PROXY:
        g = e.global_proxy
        if g is None or not g.reason or not g.future_data_target:
            issues.append(ProvenanceIssue(e.exchange_id, "FAIL", "PROXY_WITHOUT_REASON",
                                          "Global Proxy requires a reason and a future Indian data target."))
    if e.provenance_class == ProvenanceClass.INDIAN_PRIMARY:
        if e.data_status == DataStatus.SYNTHETIC:
            issues.append(ProvenanceIssue(e.exchange_id, "FAIL", "SYNTHETIC_AS_PRIMARY",
                                          "Synthetic values can never be labelled Indian Primary."))
        if e.geography and not e.geography.upper().startswith("IN"):
            issues.append(ProvenanceIssue(e.exchange_id, "FAIL", "PRIMARY_NOT_INDIAN",
                                          "Indian Primary requires an India-located process."))
    if e.pedigree is not None and e.geography.upper().startswith("IN"):
        expected = default_geographical_score(e.provenance_class, e.geography, e.data_geography)
        if e.pedigree.geographical < expected and not e.pedigree.geographical_override_reason:
            issues.append(ProvenanceIssue(
                e.exchange_id, "WARN", "GEO_SCORE_OPTIMISTIC",
                f"Geographical score {e.pedigree.geographical} is better than the class-derived default {expected}; "
                "add a geographical_override_reason."))
    return issues
