"""Model-level integrity: originals retained (test 6), explicit uncertainty, duplicate detection."""
import copy

import pytest
from pydantic import ValidationError

from lca_core.domain.models import ProductSystem, QuantitySpec, ScenarioSettings, UncertaintySpec


def test_literal_quantity_must_retain_original_value_and_unit():
    with pytest.raises(ValidationError):
        QuantitySpec(mode="LITERAL", canonical_value=1.0, canonical_unit="kg")
    q = QuantitySpec(mode="LITERAL", original_value=726.0, original_unit="g", canonical_value=1.893584, canonical_unit="kg",
                     conversion_factor=1 / 383.4)
    assert q.original_value == 726.0 and q.original_unit == "g"


def test_original_values_survive_normalisation(ps_lfp, ps_nmc):
    for ps in (ps_lfp, ps_nmc):
        for e in ps.exchanges:
            q = e.quantity
            if q.mode == "LITERAL":
                assert q.original_value is not None and q.original_unit
                assert q.original_value * q.conversion_factor == pytest.approx(q.canonical_value, rel=1e-5)


def test_ranges_need_justification_and_valid_bounds():
    with pytest.raises(ValidationError):
        UncertaintySpec(kind="UNIFORM", low=1, high=2)
    with pytest.raises(ValidationError):
        UncertaintySpec(kind="TRIANGULAR", low=1, mode=3, high=2, justification="x")
    with pytest.raises(ValidationError):
        UncertaintySpec(kind="NOT_QUANTIFIED")
    UncertaintySpec(kind="TRIANGULAR", low=1, mode=1.5, high=2, justification="documented bounds")


def test_duplicate_exchange_ids_rejected(ps_lfp):
    d = copy.deepcopy(ps_lfp.model_dump(mode="json"))
    d["exchanges"].append(copy.deepcopy(d["exchanges"][0]))
    with pytest.raises(ValidationError):
        ProductSystem.model_validate(d)


def test_low_carbon_site_requires_justification():
    with pytest.raises(ValidationError):
        ScenarioSettings(cea_edition="USER_LOW_CARBON_SITE", user_low_carbon_factor=0.1)
    ScenarioSettings(cea_edition="USER_LOW_CARBON_SITE", user_low_carbon_factor=0.1, user_low_carbon_justification="captive solar PPA, metered")


def test_boundary_stage_cannot_be_included_and_excluded(ps_lfp):
    d = copy.deepcopy(ps_lfp.model_dump(mode="json"))
    d["boundary"]["excluded_stages"].append("MATERIAL_PROCESSING")
    with pytest.raises(ValidationError):
        ProductSystem.model_validate(d)
