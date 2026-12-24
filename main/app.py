from __future__ import annotations

import mimetypes
import os
import sys
from typing import Callable, Dict, Optional

from flask import Flask, jsonify, request, send_from_directory
from werkzeug.exceptions import RequestEntityTooLarge
from werkzeug.utils import safe_join


app = Flask(__name__)

# A request body larger than this is refused with 413 before anything reads it.
app.config["MAX_CONTENT_LENGTH"] = 256 * 1024

# What one request may ask for. These keep a public demo responsive; the web page never comes close to them.
MAX_MOLECULES = 100
MAX_SMILES_LENGTH = 1000

# The built web page. When frontend/dist exists this server hands it out too, so one process is the whole app (the
# Docker image works this way). While developing, Vite serves the pages and this is never used.
app.config["FRONTEND_DIST"] = os.environ.get("P2PL_FRONTEND_DIST") or os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend", "dist"
)
mimetypes.add_type("application/wasm", ".wasm")  # RDKit's WebAssembly file must be served with this type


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

    if len(clean_smiles) > MAX_MOLECULES:
        return jsonify({"error": "too_many_molecules", "detail": f"Send at most {MAX_MOLECULES} molecules at a time."}), 400
    if any(len(item) > MAX_SMILES_LENGTH for item in clean_smiles):
        return jsonify({"error": "smiles_too_long", "detail": f"A SMILES string can have at most {MAX_SMILES_LENGTH} characters."}), 400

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
    if len(smiles.strip()) > MAX_SMILES_LENGTH:
        return jsonify({"error": "smiles_too_long", "detail": f"A SMILES string can have at most {MAX_SMILES_LENGTH} characters."}), 400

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


@app.errorhandler(RequestEntityTooLarge)
def request_too_large(_exc):
    return jsonify({"error": "request_too_large", "detail": "The request body can be at most 256 KB."}), 413


@app.after_request
def no_sniffing(response):
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    return response


def _send_page_file(root: str, name: str):
    """One file of the built page. Vite names its files in assets/ after their content, so those can be cached
    for good; everything else is revalidated. A .gz file next to the original (the Docker build makes them) is sent
    instead when the browser accepts gzip, which cuts RDKit's WebAssembly file from about 7.5 MB to about 2.7 MB."""
    served = name
    wants_gzip = "gzip" in request.headers.get("Accept-Encoding", "").lower()
    has_gzip = os.path.isfile(os.path.join(root, name + ".gz"))
    if wants_gzip and has_gzip:
        served = name + ".gz"
    immutable = name.startswith("assets/")
    response = send_from_directory(
        root,
        served,
        mimetype=mimetypes.guess_type(name)[0] or "application/octet-stream",
        conditional=True,
        max_age=31536000 if immutable else None,
    )
    if immutable:
        response.cache_control.immutable = True
    if served != name:
        response.headers["Content-Encoding"] = "gzip"
    if has_gzip:
        response.vary.add("Accept-Encoding")
    return response


@app.get("/", defaults={"path": ""})
@app.get("/<path:path>")
def web_page(path: str):
    """The React app: its files, and its index page for the routes it draws itself (/results, /audit)."""
    if path == "api" or path.startswith("api/"):
        return jsonify({"error": "not_found"}), 404  # an API address is never answered with the page
    root = app.config["FRONTEND_DIST"]
    if not os.path.isfile(os.path.join(root, "index.html")):
        return jsonify({"error": "not_found", "detail": "The web page is not built here. Run it with npm run dev."}), 404

    target = safe_join(root, path) if path else None
    if target is not None and os.path.isfile(target):
        return _send_page_file(root, path)
    if os.path.splitext(path)[1]:
        return jsonify({"error": "not_found"}), 404  # a missing file such as an old assets/app-3f2a.js is not a page
    return _send_page_file(root, "index.html")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 8001)), debug=False)
