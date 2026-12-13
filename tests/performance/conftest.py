import os

import pytest

os.environ.setdefault("HV_NO_AUTOAPP", "1")
os.environ["HV_SYNC_JOBS"] = "1"


@pytest.fixture(scope="module")
def api(tmp_path_factory):
    from services.api.app import create_app
    from tests.helpers.asgi_client import AsgiClient
    db = tmp_path_factory.mktemp("db") / "api.sqlite3"
    return AsgiClient(create_app(db))
