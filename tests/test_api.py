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
