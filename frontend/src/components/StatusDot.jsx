import { useEffect, useState } from "react";
import { fetchHealth } from "../lib/api";

// Tells the truth about the prediction service, using the /health endpoint.
export default function StatusDot() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    let alive = true;
    const check = () => fetchHealth().then((h) => alive && setHealth(h));
    check();
    window.addEventListener("focus", check);
    return () => {
      alive = false;
      window.removeEventListener("focus", check);
    };
  }, []);

  const state = !health ? "checking" : health.ready ? "ready" : health.reachable ? "degraded" : "offline";
  const label = {
    checking: "Checking service",
    ready: "Models ready",
    degraded: "Models not loaded",
    offline: "Service offline"
  }[state];

  return (
    <span className={`status status-${state}`} role="status" title={health?.detail || undefined}>
      <span className="status-dot" aria-hidden="true" />
      <span className="status-text">{label}</span>
    </span>
  );
}
