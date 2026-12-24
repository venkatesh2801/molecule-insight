"""The API server also hands out the built web page (frontend/dist), so one process is the whole app."""
import gzip
import sys

import pytest

sys.path.insert(0, "main")
import app as app_module  # noqa: E402

PAGE = "<!doctype html><title>Molecule Insight</title>"
SCRIPT = b"console.log('hello')"


@pytest.fixture()
def dist(tmp_path, monkeypatch):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text(PAGE)
    (tmp_path / "assets" / "app-abc123.js").write_bytes(SCRIPT)
    (tmp_path / "assets" / "app-abc123.js.gz").write_bytes(gzip.compress(SCRIPT))
    (tmp_path / "assets" / "plain-abc123.css").write_text("body{margin:0}")
    (tmp_path / "assets" / "engine-abc123.wasm").write_bytes(b"\x00asm\x01\x00\x00\x00")
    monkeypatch.setitem(app_module.app.config, "FRONTEND_DIST", str(tmp_path))
    return tmp_path


@pytest.fixture()
def client(dist):
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


@pytest.mark.parametrize("route", ["/", "/results", "/audit"])
def test_pages_are_the_index_and_always_revalidated(client, route):
    resp = client.get(route)
    assert resp.status_code == 200
    assert PAGE in resp.get_data(as_text=True)
    assert "no-cache" in resp.headers["Cache-Control"]


def test_hashed_assets_are_cached_for_good(client):
    resp = client.get("/assets/plain-abc123.css")
    assert resp.status_code == 200
    assert resp.mimetype == "text/css"
    assert "max-age=31536000" in resp.headers["Cache-Control"]
    assert "immutable" in resp.headers["Cache-Control"]
    assert resp.headers["X-Content-Type-Options"] == "nosniff"


def test_webassembly_has_its_own_mime_type(client):
    assert client.get("/assets/engine-abc123.wasm").mimetype == "application/wasm"


def test_gzip_copy_is_sent_only_to_browsers_that_accept_it(client):
    compressed = client.get("/assets/app-abc123.js", headers={"Accept-Encoding": "gzip, deflate, br"})
    assert compressed.headers["Content-Encoding"] == "gzip"
    assert compressed.mimetype == "text/javascript"
    assert gzip.decompress(compressed.data) == SCRIPT
    assert "Accept-Encoding" in compressed.headers["Vary"]

    plain = client.get("/assets/app-abc123.js", headers={"Accept-Encoding": "identity"})
    assert "Content-Encoding" not in plain.headers
    assert plain.data == SCRIPT


def test_unchanged_file_answers_304(client):
    first = client.get("/assets/plain-abc123.css")
    again = client.get("/assets/plain-abc123.css", headers={"If-None-Match": first.headers["ETag"]})
    assert again.status_code == 304


def test_missing_file_is_404_not_the_page(client):
    resp = client.get("/assets/old-3f2a.js")
    assert resp.status_code == 404
    assert PAGE not in resp.get_data(as_text=True)


def test_api_addresses_are_never_answered_with_the_page(client):
    for route in ("/api", "/api/nothing", "/api/predict"):  # GET on a POST-only route
        resp = client.get(route)
        assert resp.status_code == 404, route
        assert resp.get_json() == {"error": "not_found"}


def test_health_still_reaches_the_api(client, monkeypatch):
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: {})
    assert client.get("/health").get_json()["model_backend"] is True


def test_paths_outside_the_folder_are_not_served(client, tmp_path):
    secret = tmp_path.parent / "secret.txt"
    secret.write_text("do not serve")
    for route in ("/../secret.txt", "/..%2fsecret.txt", "/assets/../../secret.txt"):
        assert "do not serve" not in client.get(route).get_data(as_text=True), route


def test_without_a_build_the_server_is_only_an_api(tmp_path, monkeypatch):
    monkeypatch.setitem(app_module.app.config, "FRONTEND_DIST", str(tmp_path))  # an empty folder
    client = app_module.app.test_client()
    resp = client.get("/")
    assert resp.status_code == 404
    assert resp.get_json()["error"] == "not_found"
