import { LoaderCircle } from "lucide-react";
import { useMemo, useState } from "react";
import GlassCard from "../components/GlassCard";

function parseSmiles(input) {
  return input
    .split(/[\n,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function mockPredict(smilesList) {
  return smilesList.reduce((acc, smi) => {
    const len = smi.length;
    const aromaticFactor = (smi.match(/c/g) || []).length;
    const oxygenFactor = (smi.match(/O/g) || []).length;

    const logP = Number((0.4 * len + aromaticFactor * 0.25).toFixed(3));
    const solubility = Number((1.8 - logP * 0.55 - oxygenFactor * 0.05).toFixed(3));
    const hydration = Number((-2.5 - oxygenFactor * 0.6 + aromaticFactor * 0.2).toFixed(3));

    acc[smi] = {
      solubility,
      logP,
      hydration_energy: hydration,
      toxicity: {
        NR_AR: { probability: Number(Math.min(0.95, 0.08 * len).toFixed(3)) },
        SR_MMP: { probability: Number(Math.min(0.95, 0.05 * aromaticFactor + 0.1).toFixed(3)) }
      },
      explanation: {
        LengthProxy: len,
        AromaticCountProxy: aromaticFactor,
        OxygenCountProxy: oxygenFactor
      }
    };
    return acc;
  }, {});
}

async function fetchPredictions(smilesList) {
  const response = await fetch("/api/predict", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ smiles: smilesList })
  });

  if (!response.ok) {
    throw new Error("Prediction API is unavailable");
  }

  return response.json();
}

function summarizeToxicity(toxicity) {
  const entries = Object.entries(toxicity || {}).map(([name, value]) => ({
    name,
    probability: Number(value?.probability)
  }));

  const validEntries = entries.filter((item) => Number.isFinite(item.probability));

  if (!validEntries.length) {
    return {
      level: "Unknown",
      className: "toxicity-unknown",
      score: null,
      strongestSignal: null
    };
  }

  const strongestSignal = validEntries.reduce((maxItem, item) =>
    item.probability > maxItem.probability ? item : maxItem
  );

  const score = strongestSignal.probability;

  if (score >= 0.5) {
    return { level: "High", className: "toxicity-high", score, strongestSignal };
  }

  if (score >= 0.2) {
    return { level: "Normal", className: "toxicity-normal", score, strongestSignal };
  }

  return { level: "Low", className: "toxicity-low", score, strongestSignal };
}

export default function PredictorPage() {
  const [input, setInput] = useState("CCO\nCCCC\nc1ccccc1");
  const [results, setResults] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const count = useMemo(() => parseSmiles(input).length, [input]);

  const handlePredict = async () => {
    setLoading(true);
    setError("");
    const smilesList = parseSmiles(input);

    if (!smilesList.length) {
      setError("Please enter at least one SMILES string.");
      setLoading(false);
      return;
    }

    try {
      const data = await fetchPredictions(smilesList);
      setResults(data);
    } catch (apiError) {
      // Keeps the UI useful before backend API wiring.
      setResults(mockPredict(smilesList));
      setError(`${apiError.message}. Showing local preview predictions.`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="layout-grid">
      <GlassCard>
        <h2 className="section-title">Predict Properties</h2>
        <p className="section-text">Paste one SMILES per line. API-first with local preview fallback.</p>
        <textarea
          className="smiles-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="CCO"
        />
        <div className="predict-footer">
          <span className="counter">{count} molecule(s)</span>
          <button className="btn btn-primary" onClick={handlePredict} disabled={loading}>
            {loading ? <LoaderCircle size={16} className="spin" /> : "Run Prediction"}
          </button>
        </div>
        {error && <p className="warning">{error}</p>}
      </GlassCard>

      <div className="grid-two">
        {Object.entries(results).map(([smiles, row]) => {
          const toxicitySummary = summarizeToxicity(row.toxicity);

          return (
            <GlassCard key={smiles}>
              <h3 className="item-title">{smiles}</h3>
              <p className="item-text">Solubility: {Number(row.solubility).toFixed(3)}</p>
              <p className="item-text">LogP: {Number(row.logP).toFixed(3)}</p>
              <p className="item-text">Hydration Energy: {Number(row.hydration_energy).toFixed(3)}</p>

              <div className="toxicity-summary">
                <span className={`toxicity-badge ${toxicitySummary.className}`}>
                  Toxicity: {toxicitySummary.level}
                </span>

                {toxicitySummary.score !== null && (
                  <p className="item-text">
                    Overall risk score: {(toxicitySummary.score * 100).toFixed(1)}%
                  </p>
                )}

                {toxicitySummary.strongestSignal && (
                  <p className="item-text">
                    Strongest signal: {toxicitySummary.strongestSignal.probability.toFixed(4)}
                  </p>
                )}
              </div>
            </GlassCard>
          );
        })}
      </div>
    </div>
  );
}
