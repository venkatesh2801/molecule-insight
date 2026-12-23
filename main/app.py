from __future__ import annotations

import os
import sys
from typing import Callable, Dict, Optional

from flask import Flask, jsonify, request


app = Flask(__name__)


def _load_model_predictor() -> tuple[Optional[Callable], Optional[str]]:
    """Import the real model predictor.

    Returns (predictor, error). If the import fails, predictor is None and
    error says why. There is deliberately no fallback predictor: the API must
    never return numbers that did not come from a trained model.
    """
    scripts_dir = os.path.join(os.path.dirname(__file__), "scripts")
    if scripts_dir not in sys.path:
        sys.path.append(scripts_dir)

    try:
        from predict_esol_logp import MODEL_PATHS  # type: ignore
        from predict_esol_logp import predict as model_predict  # type: ignore
        from predict_esol_logp import warm_up  # type: ignore
    except Exception as exc:  # noqa: BLE001 - report any import failure
        return None, f"{type(exc).__name__}: {exc}"

    missing = [name for name, path in MODEL_PATHS.items() if not os.path.exists(path)]
    if missing:
        return None, f"Model checkpoints not found for: {', '.join(missing)}"

    # Load every model now. A checkpoint that cannot be loaded is reported by /health instead of
    # failing the first request, and later requests skip loading entirely.
    try:
        warm_up()
    except Exception as exc:  # noqa: BLE001 - report any load failure
        return None, f"Models failed to load: {type(exc).__name__}: {exc}"

    return model_predict, None


MODEL_PREDICTOR, MODEL_LOAD_ERROR = _load_model_predictor()


def _load_model_explainer() -> Optional[Callable]:
    """The per-atom explanation function, only when the models themselves loaded."""
    if MODEL_PREDICTOR is None:
        return None
    try:
        from predict_esol_logp import explain as model_explain  # type: ignore
    except Exception:  # noqa: BLE001 - explanations are optional, predictions still work without them
        app.logger.exception("Atom explanations are unavailable")
        return None
    return model_explain


MODEL_EXPLAINER = _load_model_explainer()


@app.get("/health")
def health():
    ready = MODEL_PREDICTOR is not None
    body: Dict[str, object] = {
        "status": "ok" if ready else "unavailable",
        "model_backend": ready,
    }
    if not ready:
        body["detail"] = MODEL_LOAD_ERROR
    return jsonify(body), (200 if ready else 503)


@app.post("/api/predict")
def predict_api():
    payload = request.get_json(silent=True) or {}
    smiles_list = payload.get("smiles", [])

    if not isinstance(smiles_list, list):
        return jsonify({"error": "Field 'smiles' must be a list."}), 400

    clean_smiles = [str(item).strip() for item in smiles_list if str(item).strip()]
    if not clean_smiles:
        return jsonify({})

    if MODEL_PREDICTOR is None:
        return (
            jsonify(
                {
                    "error": "model_unavailable",
                    "detail": MODEL_LOAD_ERROR,
                }
            ),
            503,
        )

    try:
        result = MODEL_PREDICTOR(clean_smiles)
    except Exception as exc:  # noqa: BLE001 - surface the failure to the caller
        app.logger.exception("Model prediction failed")
        return (
            jsonify(
                {
                    "error": "prediction_failed",
                    "detail": f"{type(exc).__name__}: {exc}",
                }
            ),
            500,
        )

    if not isinstance(result, dict):
        return jsonify({"error": "prediction_failed", "detail": "Model returned an unexpected result."}), 500

    return jsonify(result)


@app.post("/api/explain")
def explain_api():
    """How much each atom of one molecule moves each prediction. Body: {"smiles": "CCO"}."""
    payload = request.get_json(silent=True) or {}
    smiles = payload.get("smiles")
    if not isinstance(smiles, str) or not smiles.strip():
        return jsonify({"error": "invalid_request", "detail": "Field 'smiles' must be one SMILES string."}), 400

    if MODEL_PREDICTOR is None or MODEL_EXPLAINER is None:
        return (
            jsonify(
                {
                    "error": "model_unavailable",
                    "detail": MODEL_LOAD_ERROR or "Atom explanations could not be loaded.",
                }
            ),
            503,
        )

    try:
        return jsonify(MODEL_EXPLAINER(smiles.strip()))
    except ValueError as exc:  # a molecule the explainer refuses: unreadable, or too large
        return jsonify({"error": getattr(exc, "code", "invalid_smiles"), "detail": str(exc)}), 400
    except Exception as exc:  # noqa: BLE001 - surface the failure to the caller
        app.logger.exception("Explanation failed")
        return jsonify({"error": "explanation_failed", "detail": f"{type(exc).__name__}: {exc}"}), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=8001, debug=False)
