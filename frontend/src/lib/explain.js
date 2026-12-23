import { formatSigned } from "./properties";
import explainReference from "../data/explain.json";

// Which numbers the page shows for the atoms: one regression output, or one of the 12 assays.
export function pickShares(data, choice) {
  if (!data) return null;
  if (choice.output === "toxicity") {
    const entry = data.outputs.toxicity?.[choice.assay];
    return entry ? { ...entry, key: "toxicity" } : null;
  }
  const entry = data.outputs[choice.output];
  return entry ? { ...entry, key: choice.output } : null;
}

// The assay to open first: the one the model scores highest for this molecule.
export function topAssay(data) {
  const entries = Object.entries(data?.outputs?.toxicity || {});
  if (!entries.length) return null;
  return entries.reduce((best, entry) => (entry[1].probability > best[1].probability ? entry : best))[0];
}

// The share, in the output's unit, that draws a full-size halo.
export function scaleFor(key) {
  return explainReference.scale[key];
}

// +0.31 or \u22120.31, never a signed zero.
export function signed(value, digits) {
  const text = formatSigned(value, digits);
  return value > 0 && Number(text) !== 0 ? `+${text}` : text;
}
