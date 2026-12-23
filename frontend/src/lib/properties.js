import reference from "../data/reference.json";


// How each predicted property is described, drawn and worded.
export const PROPERTIES = {
  solubility: {
    key: "solubility",
    title: "Solubility in water",
    plain: "How much dissolves. Higher is more soluble.",
    unit: "log mol/L",
    axis: [-12, 2],
    ticks: [-12, -8, -4, 0],
    digits: 2,
    compare: (pct, n) => `More soluble than ${pct}% of the ${n.toLocaleString("en-US")} measured compounds.`,
    flip: false
  },
  logP: {
    key: "logP",
    title: "Lipophilicity",
    plain: "Preference for fat over water, as logD. Higher is more fat-loving.",
    unit: "logD",
    axis: [-2, 5],
    ticks: [-2, 0, 2, 4],
    digits: 2,
    compare: (pct, n) => `More lipophilic than ${pct}% of the ${n.toLocaleString("en-US")} measured compounds.`,
    flip: false
  },
  hydration_energy: {
    key: "hydration_energy",
    title: "Hydration free energy",
    plain: "Energy change on dissolving in water. More negative means water likes it more.",
    unit: "kcal/mol",
    axis: [-27, 5],
    ticks: [-25, -20, -15, -10, -5, 0],
    digits: 1,
    // Percent of measured compounds that hydrate less strongly (a higher, less negative value).
    compare: (pct, n) => `Hydrates more strongly than ${pct}% of the ${n.toLocaleString("en-US")} measured compounds.`,
    flip: true
  }
};

export const PROPERTY_ORDER = ["solubility", "logP", "hydration_energy"];

export function referenceFor(key) {
  return reference.properties[key];
}

export const toxicity = reference.toxicity;

// Share of measured compounds below `value`, from the 0-100 percentile table.
export function percentileOf(value, quantiles) {
  if (value <= quantiles[0]) return 0;
  if (value >= quantiles[quantiles.length - 1]) return 100;
  let i = 0;
  while (quantiles[i + 1] < value) i += 1;
  const span = quantiles[i + 1] - quantiles[i] || 1;
  return i + (value - quantiles[i]) / span;
}

export function comparisonText(key, value) {
  const prop = PROPERTIES[key];
  const ref = referenceFor(key);
  const below = percentileOf(value, ref.quantiles);
  const pct = Math.round(prop.flip ? 100 - below : below);
  return prop.compare(Math.min(99, Math.max(1, pct)), ref.n);
}

// Typographic minus, and no minus sign on a value that rounds to zero.
export function formatSigned(value, digits = 2) {
  const text = Math.abs(value).toFixed(digits);
  return value < 0 && Number(text) !== 0 ? `\u2212${text}` : text;
}

export function formatValue(key, value) {
  return formatSigned(value, PROPERTIES[key].digits);
}


// ---- Atom explanations ("Why this answer") ----------------------------------------------------------------------
// `scale` is the share (in the output's unit) that draws a full-size halo. It is the 90th percentile of the
// absolute atom shares over the held-out test molecules, written by main/scripts/explain_eval.py, so a halo has the
// same size for a given amount of effect in every molecule.
export const WHY_OUTPUTS = [
  { key: "solubility", label: "Solubility" },
  { key: "logP", label: "Lipophilicity" },
  { key: "hydration_energy", label: "Hydration" },
  { key: "toxicity", label: "Toxicity" }
];

export const WHY_WORDS = {
  solubility: { name: "solubility", up: "more soluble", down: "less soluble", unit: "log mol/L", digits: 2 },
  logP: { name: "lipophilicity", up: "more fat-loving", down: "less fat-loving", unit: "logD", digits: 2 },
  hydration_energy: { name: "hydration energy", up: "hydrated less strongly", down: "hydrated more strongly", unit: "kcal/mol", digits: 1 },
  toxicity: { name: "toxicity score", up: "more likely to be flagged", down: "less likely to be flagged", unit: "log-odds", digits: 2 }
};
