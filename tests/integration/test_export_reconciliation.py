"""Mandatory scientific test 15: exported values and methodology match the result snapshot; package is reproducible."""
import csv
import io
import json
import subprocess
import sys
import zipfile

import pytest

from lca_core.calculation import calculate
from lca_core.reporting import build_package, export_csv_bundle, export_html, export_pdf, export_xlsx, export_zip
from lca_core.scenarios import resolve
from lca_core.uncertainty import run_monte_carlo
from lca_core.validation import run_validation


@pytest.fixture()
def pkg(ps_lfp, baseline):
    inv = resolve(ps_lfp, baseline)
    res = calculate(inv)
    return build_package(study_meta={"study_id": "ST-T", "title": "test", "version_no": 1}, ps=ps_lfp, scenario=baseline, inv=inv,
                         result=res, mc=run_monte_carlo(inv, runs=1000, seed=5), validation=run_validation(ps_lfp, baseline))


def test_csv_summary_and_contributions_match_snapshot(pkg):
    files = export_csv_bundle(pkg)
    summary = {r["metric"]: r["value"] for r in csv.DictReader(io.StringIO(files["summary.csv"]))}
    assert float(summary["core_total_kgco2e"]) == pytest.approx(pkg["deterministic_result"]["total"]["value"], abs=1e-9)
    rows = list(csv.DictReader(io.StringIO(files["contributions.csv"])))
    assert sum(float(r["value_kgco2e"]) for r in rows) == pytest.approx(pkg["deterministic_result"]["total"]["value"], abs=1e-9)
    gaps = list(csv.DictReader(io.StringIO(files["exclusions_and_gaps.csv"])))
    assert any(g["kind"] == "UNRESOLVED" and g["exchange_id"] == "X20" for g in gaps)


def test_zip_reproduces_headline_independently(pkg, tmp_path):
    z = zipfile.ZipFile(io.BytesIO(export_zip(pkg)))
    z.extractall(tmp_path)
    assert {"package.json", "reproduce.py", "report.html", "report.pdf", "workbook.xlsx"} <= set(z.namelist())
    out = subprocess.run([sys.executable, "-I", "reproduce.py", "package.json"], cwd=tmp_path, capture_output=True, text=True)
    assert out.returncode == 0 and "MATCH" in out.stdout
    data = json.loads((tmp_path / "package.json").read_text())
    assert data["deterministic_result"]["total"]["value"] == pkg["deterministic_result"]["total"]["value"]
    assert all(s["raw_content_included"] is False for s in data["sources"])


def test_html_pdf_xlsx_render(pkg):
    html = export_html(pkg)
    assert f"{pkg['deterministic_result']['total']['value']:.2f}" in html and "Provenance share" in html
    assert export_pdf(pkg)[:4] == b"%PDF"
    assert export_xlsx(pkg)[:2] == b"PK"


def test_synthetic_exports_are_labelled(ps_pt, baseline):
    inv = resolve(ps_pt, baseline)
    p = build_package(study_meta={"title": "pt", "version_no": 1}, ps=ps_pt, scenario=baseline, inv=inv, result=calculate(inv))
    assert p["synthetic"] is True
    assert "SYNTHETIC" in export_html(p)
    assert "SYNTHETIC" in export_csv_bundle(p)["inventory.csv"]
