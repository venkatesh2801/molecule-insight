import { useEffect, useState } from "react";
import { explain } from "./api";

const cache = new Map();

const IDLE = { status: "idle", data: null, error: null, smiles: null };

// Fetches the per-atom explanation of one molecule once, and remembers it. `saved` is an explanation that shipped
// with the page (used when the service is offline), so no request is made for it.
export function useExplanation(smiles, enabled, saved) {
  const [state, setState] = useState(IDLE);

  useEffect(() => {
    if (!enabled || !smiles) {
      setState(IDLE);
      return undefined;
    }
    if (saved) {
      setState({ status: "done", data: saved, error: null, smiles });
      return undefined;
    }
    if (cache.has(smiles)) {
      setState({ status: "done", data: cache.get(smiles), error: null, smiles });
      return undefined;
    }
    let alive = true;
    setState({ status: "loading", data: null, error: null, smiles });
    explain(smiles)
      .then((data) => {
        cache.set(smiles, data);
        if (alive) setState({ status: "done", data, error: null, smiles });
      })
      .catch((error) => {
        if (alive) setState({ status: "error", data: null, error, smiles });
      });
    return () => {
      alive = false;
    };
  }, [smiles, enabled, saved]);

  // Never hand back the explanation of the molecule that was on show a moment ago: its atoms belong to another drawing.
  return state.smiles === smiles || state.status === "idle" ? state : { status: enabled && smiles ? "loading" : "idle", data: null, error: null, smiles };
}
