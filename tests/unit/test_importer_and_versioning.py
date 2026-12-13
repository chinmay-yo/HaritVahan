"""Ingestion (test 14 at the domain level) and immutable study versioning (P0.1)."""
import copy
from pathlib import Path

import pytest

from lca_core.inventory import parse_inventory_file
from lca_core.study import PatchError, apply_patch, content_hash, seed_payload

TEMPLATE = (Path(__file__).resolve().parents[2] / "data" / "schemas" / "inventory_import_template.csv").read_bytes()


def test_template_imports_successfully_and_keeps_originals():
    r = parse_inventory_file("t.csv", TEMPLATE)
    assert r.status == "SUCCEEDED" and r.rows_valid == 1
    q = r.exchanges[0]["quantity"]
    assert q["original_value"] == 45.0 and q["original_unit"] == "g" and q["canonical_value"] == pytest.approx(0.045)
    assert any(w["code"] == "SYNTHETIC" for w in r.warnings)


def test_missing_columns_fail():
    r = parse_inventory_file("t.csv", b"exchange_id,flow_name\nA,B\n")
    assert r.status == "FAILED" and r.errors[0]["code"] == "MISSING_COLUMNS"


def test_partial_file_is_partial_not_success():
    bad = TEMPLATE.decode().splitlines()
    row = bad[1].replace("IMP01", "IMP02").replace(",45,g,", ",-5,g,")
    data = "\n".join([bad[0], bad[1], row]).encode()
    r = parse_inventory_file("t.csv", data)
    assert r.status == "PARTIAL" and r.rows_valid == 1
    assert any(e["code"] == "NEGATIVE_QUANTITY" for e in r.errors)


def test_unknown_source_and_unit_errors():
    lines = TEMPLATE.decode().splitlines()
    data = "\n".join([lines[0], lines[1].replace("SRC-ICA-2023", "SRC-NOPE")]).encode()
    assert parse_inventory_file("t.csv", data).status == "FAILED"
    data2 = "\n".join([lines[0], lines[1].replace(",45,g,", ",45,kWh,")]).encode()
    r2 = parse_inventory_file("t.csv", data2)
    assert r2.status == "FAILED" and any(e["code"] == "UNIT_MISMATCH" for e in r2.errors)


def test_duplicate_ids_and_empty_and_unsupported():
    lines = TEMPLATE.decode().splitlines()
    assert parse_inventory_file("t.csv", "\n".join([lines[0], lines[1], lines[1]]).encode()).status == "PARTIAL"
    assert parse_inventory_file("t.csv", b"").status == "FAILED"
    assert parse_inventory_file("t.xlsx", b"x").status == "FAILED"
    assert parse_inventory_file("t.json", b"{not json").status == "FAILED"
    assert parse_inventory_file("t.csv", TEMPLATE, existing_ids={"IMP01"}).status == "FAILED"


def test_schema_drift_reported():
    lines = TEMPLATE.decode().splitlines()
    data = "\n".join([lines[0] + ",new_col", lines[1] + ",x"]).encode()
    r = parse_inventory_file("t.csv", data)
    assert r.status == "SUCCEEDED" and r.schema_issues


def test_versioning_is_copy_on_write(ps_lfp):
    p0 = seed_payload(ps_lfp.model_dump(mode="json"), ["TPL-BASELINE", "TPL-DOMESTIC-CELLS"])
    snapshot = copy.deepcopy(p0)
    p1 = apply_patch(p0, [{"op": "update_parameter", "param_id": "sea_distance_km", "value": 6500}])
    assert p0 == snapshot
    assert content_hash(p0) != content_hash(p1)
    assert next(p for p in p1["product_system"]["parameters"] if p["param_id"] == "sea_distance_km")["value"] == 6500


def test_invalid_patches_rejected(ps_lfp):
    p0 = seed_payload(ps_lfp.model_dump(mode="json"), ["TPL-BASELINE"])
    with pytest.raises(PatchError):
        apply_patch(p0, [{"op": "remove_scenario", "scenario_id": p0["baseline_scenario_id"]}])
    with pytest.raises(PatchError):
        apply_patch(p0, [{"op": "update_exchange", "exchange_id": "X06", "changes": {"quantity": {"canonical_value": 2.0}}}])
    with pytest.raises(PatchError):
        apply_patch(p0, [{"op": "frobnicate"}])
    with pytest.raises(PatchError):
        apply_patch(p0, [{"op": "update_exchange", "exchange_id": "X06", "changes": {"provenance_class": "NOT_A_CLASS"}}])


def test_pedigree_lognormal_without_scores_is_rejected():
    """A pedigree-based distribution needs the five scores; otherwise it would be invented (P0.6)."""
    lines = TEMPLATE.decode().splitlines()
    hdr = lines[0].split(",")
    row = lines[1].split(",")
    vals = dict(zip(hdr, row))
    vals.update({"uncertainty_kind": "LOGNORMAL_PEDIGREE", "pedigree_reliability": "", "pedigree_completeness": "", "pedigree_temporal": "",
                 "pedigree_geographical": "", "pedigree_technological": "", "data_status": "SOURCED", "source_ids": "SRC-ICA-2023"})
    data = "\n".join([lines[0], ",".join(vals[h] for h in hdr)]).encode()
    r = parse_inventory_file("t.csv", data)
    assert r.status == "FAILED"
    assert any(e["code"] == "PEDIGREE_REQUIRED" for e in r.errors)
