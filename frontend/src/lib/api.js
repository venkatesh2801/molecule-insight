export class ApiError extends Error {
  constructor(message, { status, code, detail } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export async function fetchHealth() {
  try {
    const response = await fetch("/health");
    const body = await response.json().catch(() => ({}));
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
  if (!response.ok) {
    const message =
      body.error === "model_unavailable"
        ? "The service is running but the trained models are not loaded."
        : body.error === "prediction_failed"
          ? "The models failed while predicting."
          : `Prediction failed (HTTP ${response.status}).`;
    throw new ApiError(message, { status: response.status, code: body.error, detail: body.detail });
  }
  return body;
}
