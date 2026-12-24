export class ApiError extends Error {
  constructor(message, { status, code, detail } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

// A server error with no JSON in it is not an answer from the API. It is the dev proxy saying nothing is listening.
const isSilent = (response, body) => response.status >= 500 && Object.keys(body).length === 0;

// The server's own limits (too many molecules, a very long SMILES). Its message already says what to change.
const LIMIT_ERRORS = new Set(["too_many_molecules", "smiles_too_long", "request_too_large"]);

export async function fetchHealth() {
  try {
    const response = await fetch("/health");
    const body = await response.json().catch(() => ({}));
    if (isSilent(response, body)) return { reachable: false, ready: false, detail: "The prediction service is not running." };
    return { reachable: true, ready: response.ok && body.model_backend === true, detail: body.detail || "" };
  } catch {
    return { reachable: false, ready: false, detail: "The prediction service is not running." };
  }
}

export async function predict(smilesList) {
  let response;
  try {
    response = await fetch("/api/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ smiles: smilesList })
    });
  } catch {
    throw new ApiError("The prediction service is not running.", { code: "offline" });
  }
  const body = await response.json().catch(() => ({}));
  if (isSilent(response, body)) throw new ApiError("The prediction service is not running.", { code: "offline" });
  if (!response.ok) {
    const message =
      body.error === "model_unavailable"
        ? "The service is running but the trained models are not loaded."
        : body.error === "prediction_failed"
          ? "The models failed while predicting."
          : LIMIT_ERRORS.has(body.error) && body.detail
            ? body.detail
            : `Prediction failed (HTTP ${response.status}).`;
    throw new ApiError(message, { status: response.status, code: body.error, detail: body.detail });
  }
  return body;
}

// How much each atom of one molecule moves each prediction (POST /api/explain).
export async function explain(smiles) {
  let response;
  try {
    response = await fetch("/api/explain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ smiles })
    });
  } catch {
    throw new ApiError("The prediction service is not running.", { code: "offline" });
  }
  const body = await response.json().catch(() => ({}));
  if (isSilent(response, body)) throw new ApiError("The prediction service is not running.", { code: "offline" });
  if (!response.ok) {
    const missingRoute = response.status === 404;
    const message = missingRoute
      ? "The running API cannot explain predictions yet."
      : body.error === "model_unavailable"
        ? "The service is running but the trained models are not loaded."
        : body.error === "invalid_smiles"
          ? "The service could not read this structure."
          : body.error === "molecule_too_large"
            ? "This molecule is too large to explain."
            : LIMIT_ERRORS.has(body.error) && body.detail
              ? body.detail
              : `The explanation failed (HTTP ${response.status}).`;
    throw new ApiError(message, { status: response.status, code: missingRoute ? "no_route" : body.error, detail: missingRoute ? "Restart it from the project folder with python main/app.py after updating the code." : body.detail });
  }
  return body;
}
