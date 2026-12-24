"""The API must fail loudly instead of inventing predictions."""
import sys

import pytest

sys.path.insert(0, "main")
import app as app_module  # noqa: E402


@pytest.fixture()
def client():
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


def test_predict_returns_503_when_model_missing(client, monkeypatch):
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", None)
    monkeypatch.setattr(app_module, "MODEL_LOAD_ERROR", "ImportError: no chemprop")
    resp = client.post("/api/predict", json={"smiles": ["CCO"]})
    assert resp.status_code == 503
    body = resp.get_json()
    assert body["error"] == "model_unavailable"
    assert "CCO" not in body  # no per-molecule numbers


def test_predict_returns_500_when_inference_fails(client, monkeypatch):
    def boom(_smiles):
        raise RuntimeError("checkpoint not found")

    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", boom)
    resp = client.post("/api/predict", json={"smiles": ["CCO"]})
    assert resp.status_code == 500
    body = resp.get_json()
    assert body["error"] == "prediction_failed"
    assert "checkpoint not found" in body["detail"]


def test_predict_passes_through_model_output(client, monkeypatch):
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: {s[0]: {"solubility": -0.5}})
    resp = client.post("/api/predict", json={"smiles": ["CCO"]})
    assert resp.status_code == 200
    assert resp.get_json() == {"CCO": {"solubility": -0.5}}


def test_health_reports_real_state(client, monkeypatch):
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", None)
    monkeypatch.setattr(app_module, "MODEL_LOAD_ERROR", "ImportError: x")
    resp = client.get("/health")
    assert resp.status_code == 503
    assert resp.get_json()["model_backend"] is False
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: {})
    assert client.get("/health").get_json()["model_backend"] is True


def test_no_local_fallback_predictor_exists():
    assert not hasattr(app_module, "_local_predict")


def test_predict_accepts_the_largest_allowed_request(client, monkeypatch):
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: {item: {} for item in s})
    smiles = [f"C{'C' * i}" for i in range(app_module.MAX_MOLECULES)]
    assert client.post("/api/predict", json={"smiles": smiles}).status_code == 200


def test_predict_refuses_too_many_molecules(client, monkeypatch):
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: pytest.fail("the models must not run"))
    smiles = [f"C{'C' * i}" for i in range(app_module.MAX_MOLECULES + 1)]
    resp = client.post("/api/predict", json={"smiles": smiles})
    assert resp.status_code == 400
    assert resp.get_json()["error"] == "too_many_molecules"


def test_predict_refuses_a_very_long_smiles(client, monkeypatch):
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: pytest.fail("the models must not run"))
    resp = client.post("/api/predict", json={"smiles": ["C" * (app_module.MAX_SMILES_LENGTH + 1)]})
    assert resp.status_code == 400
    assert resp.get_json()["error"] == "smiles_too_long"


def test_explain_refuses_a_very_long_smiles(client, monkeypatch):
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: {})
    monkeypatch.setattr(app_module, "MODEL_EXPLAINER", lambda s: pytest.fail("the models must not run"))
    resp = client.post("/api/explain", json={"smiles": "C" * (app_module.MAX_SMILES_LENGTH + 1)})
    assert resp.status_code == 400
    assert resp.get_json()["error"] == "smiles_too_long"


def test_a_huge_request_body_is_refused_before_it_is_read(client):
    resp = client.post("/api/predict", data="x" * (300 * 1024), content_type="application/json")
    assert resp.status_code == 413
    assert resp.get_json()["error"] == "request_too_large"
