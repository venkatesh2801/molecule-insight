import ev from "../data/evaluation.json";

// Everything on the Results page is computed from these runs, never typed in by hand.

export const DATASETS = [
  { key: "esol", label: "ESOL", subject: "Water solubility", unit: "log10 mol/L", metric: "rmse", digits: 2 },
  { key: "lipophilicity", label: "Lipophilicity", subject: "Lipophilicity as logD", unit: "logD", metric: "rmse", digits: 2 },
  { key: "freesolv", label: "FreeSolv", subject: "Hydration free energy", unit: "kcal/mol", metric: "rmse", digits: 2 },
  { key: "tox21", label: "Tox21", subject: "Twelve toxicity assays", unit: "AUC", metric: "auc", digits: 3 }
];

export const MODELS = {
  chemprop: { key: "chemprop", label: "Chemprop", note: "Graph neural network, 30 epochs, untuned", color: "var(--prediction)" },
  rf_morgan: { key: "rf_morgan", label: "Random forest", note: "500 trees on Morgan fingerprints", color: "var(--measured)" },
  train_mean: { key: "train_mean", label: "Training mean", note: "Always predicts the average", color: "var(--slate)" }
};

const mean = (values) => values.reduce((sum, v) => sum + v, 0) / values.length;
const sampleSd = (values) => {
  if (values.length < 2) return 0;
  const m = mean(values);
  return Math.sqrt(values.reduce((sum, v) => sum + (v - m) ** 2, 0) / (values.length - 1));
};

export function cell(dataset, split, model) {
  const rows = ev.runs.filter((r) => r.dataset === dataset && r.split === split && r.model === model).sort((a, b) => a.seed - b.seed);
  if (!rows.length) return null;
  const values = rows.map((r) => r.value);
  return { mean: mean(values), sd: sampleSd(values), values, n: values.length, nTest: rows[0].n_test };
}

export function crossCell(variant, model) {
  const rows = ev.cross.filter((r) => r.variant === variant && r.model === model).sort((a, b) => a.seed - b.seed);
  if (!rows.length) return null;
  const values = rows.map((r) => r.rmse);
  return { mean: mean(values), sd: sampleSd(values), values, n: values.length, nTest: rows[0].n_test, nTrain: rows[0].n_train };
}

export const similarity = ev.similarity;
export const uncertainty = ev.uncertainty;

const higherIsBetter = (dataset) => DATASETS.find((d) => d.key === dataset).metric === "auc";

// In how many seeds does `a` beat `b`? Seeds are paired: the same split and data for both models.
export function seedWins(dataset, split, a, b) {
  const ca = cell(dataset, split, a);
  const cb = cell(dataset, split, b);
  const up = higherIsBetter(dataset);
  const wins = ca.values.filter((v, i) => (up ? v > cb.values[i] : v < cb.values[i])).length;
  return { wins, of: ca.n };
}

// Clear win, clear loss, or a tie: the difference must exceed the larger seed-to-seed spread.
export function verdict(dataset, split) {
  const c = cell(dataset, split, "chemprop");
  const r = cell(dataset, split, "rf_morgan");
  const advantage = higherIsBetter(dataset) ? c.mean - r.mean : r.mean - c.mean;
  const noise = Math.max(c.sd, r.sd);
  if (advantage > noise) return "win";
  if (advantage < -noise) return "loss";
  return "tie";
}

export function listOf(items) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function fmt(value, digits) {
  return value.toFixed(digits);
}

export function pm(stat, digits) {
  return `${fmt(stat.mean, digits)} \u00b1 ${fmt(stat.sd, digits)}`;
}
