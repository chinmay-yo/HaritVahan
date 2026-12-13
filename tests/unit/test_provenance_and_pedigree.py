"""Mandatory scientific tests 5 & 12 (provenance) plus pedigree-matrix behaviour."""
import copy
import math

import pytest

from lca_core.domain.enums import ProvenanceClass as PC
from lca_core.domain.models import Exchange, Pedigree
from lca_core.provenance import combine_classes, default_geographical_score, pedigree_sigma, suggest_class, validate_exchange_provenance


def _ex(ps, eid):
    return next(e for e in ps.exchanges if e.exchange_id == eid)


def test_every_exchange_has_class_and_source_or_unresolved(ps_lfp, ps_nmc, ps_pt):
    for ps in (ps_lfp, ps_nmc, ps_pt):
        for e in ps.exchanges:
            fails = [i for i in validate_exchange_provenance(e) if i.severity == "FAIL"]
            assert not fails, (e.exchange_id, fails)
            assert e.provenance_class is not None or e.data_status.value == "UNRESOLVED"


def test_no_exchange_silently_indian_primary(ps_lfp, ps_nmc):
    for ps in (ps_lfp, ps_nmc):
        assert all(e.provenance_class != PC.INDIAN_PRIMARY for e in ps.exchanges)


def test_adapted_requires_note_and_reference(ps_lfp):
    e = _ex(ps_lfp, "X14").model_copy(update={"adaptation": None})
    codes = {i.code for i in validate_exchange_provenance(e)}
    assert "ADAPTED_WITHOUT_NOTE" in codes


def test_proxy_requires_reason_and_target(ps_lfp):
    e = _ex(ps_lfp, "X06").model_copy(update={"global_proxy": None})
    assert "PROXY_WITHOUT_REASON" in {i.code for i in validate_exchange_provenance(e)}


def test_synthetic_can_never_be_primary(ps_pt):
    d = copy.deepcopy(_ex(ps_pt, "P01").model_dump())
    d.update({"provenance_class": "INDIAN_PRIMARY", "geography": "IN"})
    e = Exchange.model_validate(d)
    assert "SYNTHETIC_AS_PRIMARY" in {i.code for i in validate_exchange_provenance(e)}


def test_decision_tree():
    assert suggest_class(True, True) == PC.INDIAN_PRIMARY
    assert suggest_class(False, True) == PC.INDIAN_ADAPTED
    assert suggest_class(False, False) == PC.GLOBAL_PROXY


def test_class_feeds_geographical_score_for_india_located_processes():
    assert default_geographical_score(PC.INDIAN_PRIMARY, "IN", "IN") == 1
    assert default_geographical_score(PC.INDIAN_ADAPTED, "IN-TN", "IN") == 2
    assert default_geographical_score(PC.GLOBAL_PROXY, "IN", "GLO") == 4
    assert default_geographical_score(PC.GLOBAL_PROXY, "IN", "DE") == 5
    # processes located abroad by scenario compare data geography with production country
    assert default_geographical_score(PC.GLOBAL_PROXY, "CN", "CN") == 1


def test_combined_class_is_least_india_specific():
    assert combine_classes(PC.INDIAN_ADAPTED, PC.GLOBAL_PROXY) == PC.GLOBAL_PROXY
    assert combine_classes(PC.INDIAN_ADAPTED, PC.INDIAN_PRIMARY) == PC.INDIAN_ADAPTED
    assert combine_classes(PC.GLOBAL_PROXY, None) == PC.GLOBAL_PROXY


def test_pedigree_sigma_matches_ecoinvent_table():
    p = Pedigree(reliability=2, completeness=3, temporal=1, geographical=4, technological=3)
    var = 0.0006 + 0.0006 + 0.0006 + 0.0 + 0.0006 + 0.008
    assert pedigree_sigma(p, 0.0006) == pytest.approx(math.sqrt(var))
    worst = Pedigree(reliability=5, completeness=5, temporal=5, geographical=5, technological=5)
    assert pedigree_sigma(worst, 0.0006) > pedigree_sigma(p, 0.0006)
