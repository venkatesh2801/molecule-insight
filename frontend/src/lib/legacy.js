// The fallback "predictor" that the first version of the API used whenever the model failed to load.
// It never looked at chemistry: it counted characters. This is a line-for-line port of the original
// Python (main/app.py at commit 75171a1, removed in PR #2), kept here only to show what it did.
export const LEGACY_SOURCE = `length   = len(text)
aromatic = text.count("c")
oxygen   = text.count("O")

log_p        = round(0.4 * length + aromatic * 0.25, 3)
solubility   = round(1.8 - log_p * 0.55 - oxygen * 0.05, 3)
hydration    = round(-2.5 - oxygen * 0.6 + aromatic * 0.2, 3)
NR_AR_prob   = round(min(0.95, 0.08 * length), 3)
SR_MMP_prob  = round(min(0.95, 0.05 * aromatic + 0.1), 3)`;

const count = (text, ch) => [...text].filter((c) => c === ch).length;

export function legacyPredict(input) {
  const text = input.trim();
  const length = text.length;
  const aromatic = count(text, "c");
  const oxygen = count(text, "O");
  const logP = 0.4 * length + aromatic * 0.25;
  return {
    solubility: 1.8 - logP * 0.55 - oxygen * 0.05,
    logP,
    hydration_energy: -2.5 - oxygen * 0.6 + aromatic * 0.2,
    nrAr: Math.min(0.95, 0.08 * length),
    srMmp: Math.min(0.95, 0.05 * aromatic + 0.1),
    length,
    aromatic,
    oxygen
  };
}
