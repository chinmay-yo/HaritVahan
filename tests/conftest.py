import os
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from lca_core import reference  # noqa: E402
from lca_core.scenarios import scenario_from_template  # noqa: E402


@pytest.fixture(scope="session")
def ps_lfp():
    return reference.case_study("PS-LFP-E2W3W-PACK")


@pytest.fixture(scope="session")
def ps_nmc():
    return reference.case_study("PS-NMC811-E2W3W-PACK")


@pytest.fixture(scope="session")
def ps_pt():
    return reference.case_study("PS-E2W-POWERTRAIN-SYNTH")


@pytest.fixture()
def baseline():
    return scenario_from_template("TPL-BASELINE")


@pytest.fixture()
def domestic():
    return scenario_from_template("TPL-DOMESTIC-CELLS")


@pytest.fixture()
def tmp_db(tmp_path, monkeypatch):
    db = tmp_path / "hv.sqlite3"
    monkeypatch.setenv("HV_DB_PATH", str(db))
    return db
