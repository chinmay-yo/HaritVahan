"""Stateless deployments: every serverless copy of the API seeds its own database (Vercel keeps it in /tmp).

The copies must agree on every ID a browser can hold, so a request still works when another copy answers it, or when the
copy that served the page has gone idle and a new one has started.
"""
import os

import pytest

os.environ.setdefault("HV_NO_AUTOAPP", "1")
os.environ["HV_SYNC_JOBS"] = "1"


@pytest.fixture(scope="module")
def copies(tmp_path_factory):
    from services.api.app import create_app
    from tests.helpers.asgi_client import AsgiClient
    return [AsgiClient(create_app(tmp_path_factory.mktemp(f"copy{i}") / "hv.sqlite3")) for i in (1, 2)]


def _ids(client):
    studies = {s["study_id"]: s["current_version_id"] for s in client.get("/api/v1/studies").json()["studies"]}
    runs = {sid: sorted(r["run_id"] for r in client.get(f"/api/v1/studies/{sid}/runs").json()["runs"]) for sid in studies}
    return studies, runs


def test_seeded_copies_agree_on_study_version_and_run_ids(copies):
    a, b = copies
    studies_a, runs_a = _ids(a)
    studies_b, runs_b = _ids(b)
    assert set(studies_a) >= {"ST-LFP-CASE", "ST-NMC811-VARIANT", "ST-PT-SYNTHETIC"}
    assert studies_a == studies_b
    assert runs_a == runs_b and all(runs_a.values())


def test_a_request_built_on_one_copy_is_answered_by_another(copies):
    a, b = copies
    vid = a.get("/api/v1/studies/ST-LFP-CASE").json()["current_version_id"]
    body = {"scenario_id": "SC-MADE-IN-INDIA", "version_id": vid}
    ra, rb = (c.post("/api/v1/studies/ST-LFP-CASE/calculate", json=body) for c in (a, b))
    assert ra.status_code == rb.status_code == 200
    assert ra.json()["run_id"] == rb.json()["run_id"]  # the pre-computed snapshot, under the same ID on both copies
    assert ra.json()["result"]["total"]["value"] == rb.json()["result"]["total"]["value"]
    val = b.get("/api/v1/studies/ST-LFP-CASE/validation", params={"scenario_id": "SC-BASELINE", "version_id": vid})
    assert val.status_code == 200
    mc = next(r for r in a.get("/api/v1/studies/ST-LFP-CASE/runs", params={"kind": "MONTE_CARLO"}).json()["runs"]
              if r["scenario_id"] == "SC-BASELINE")
    assert b.get(f"/api/v1/runs/{mc['run_id']}").status_code == 200
    export = b.get("/api/v1/studies/ST-LFP-CASE/export",
                   params={"scenario_id": "SC-BASELINE", "format": "json", "mc_run_id": mc["run_id"], "version_id": vid})
    assert export.status_code == 200


def test_ids_made_after_seeding_stay_random(copies):
    a, _ = copies
    jobs = [a.post("/api/v1/studies/ST-LFP-CASE/montecarlo", json={"scenario_id": "SC-HV-PLANT", "runs": 500, "seed": 7}).json()
            for _ in range(2)]
    assert jobs[0]["job_id"] != jobs[1]["job_id"]  # a cached repeat still gets its own job record
    assert jobs[0]["run_id"] == jobs[1]["run_id"]  # and returns the same stored run
