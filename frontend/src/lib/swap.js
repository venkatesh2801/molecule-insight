// Swapping one atom of a molecule for another element by editing its SMILES string in place.
// The atoms of a SMILES string are numbered in the order they appear, which is also the order RDKit, the explanation
// and the drawing use. Replacing a token without moving any other keeps all of those numbers valid.

const TWO_LETTER = new Set(["Cl", "Br"]);
const ONE_LETTER = new Set(["B", "C", "N", "O", "P", "S", "F", "I", "b", "c", "n", "o", "p", "s", "*"]);

/** Where each atom of a SMILES string sits in the text: [{ start, end, text, bracket }] in atom order. */
export function atomTokens(smiles) {
  const tokens = [];
  let i = 0;
  while (i < smiles.length) {
    const ch = smiles[i];
    if (ch === "[") {
      const close = smiles.indexOf("]", i);
      if (close < 0) break;
      tokens.push({ start: i, end: close + 1, text: smiles.slice(i, close + 1), bracket: true });
      i = close + 1;
    } else if (TWO_LETTER.has(smiles.slice(i, i + 2))) {
      tokens.push({ start: i, end: i + 2, text: smiles.slice(i, i + 2), bracket: false });
      i += 2;
    } else if (ONE_LETTER.has(ch)) {
      tokens.push({ start: i, end: i + 1, text: ch, bracket: false });
      i += 1;
    } else if (ch === "%") {
      i += 3; // a two-digit ring closure
    } else {
      i += 1;
    }
  }
  return tokens;
}

const ALIPHATIC = ["C", "N", "O", "S", "F", "Cl", "Br"];
const AROMATIC = ["c", "n", "o", "s"];

/** The elements an atom may be swapped for, or null when the atom is written in a form this does not edit. */
export function swapChoices(smiles, atomIndex) {
  const token = atomTokens(smiles)[atomIndex];
  if (!token || token.bracket || token.text === "*") return null;
  const aromatic = token.text === token.text.toLowerCase();
  return { token, choices: aromatic ? AROMATIC : ALIPHATIC, current: token.text };
}

export function applySwap(smiles, atomIndex, element) {
  const token = atomTokens(smiles)[atomIndex];
  if (!token) return smiles;
  return smiles.slice(0, token.start) + element + smiles.slice(token.end);
}

/**
 * Every swap of one atom, each with the SMILES it would give and whether that is a molecule at all.
 * `isValid(smiles)` is asked of RDKit by the caller.
 */
export function swapOptions(smiles, atomIndex, isValid) {
  const found = swapChoices(smiles, atomIndex);
  if (!found) return null;
  return found.choices.map((element) => {
    const next = applySwap(smiles, atomIndex, element);
    const current = element === found.current;
    return { element, smiles: next, current, valid: current || isValid(next) };
  });
}

/** Replace the `lineIndex`-th non-empty line of a multi-line input, keeping the other lines as they were. */
export function replaceLine(text, lineIndex, replacement) {
  const parts = text.split(/\r?\n/);
  let seen = -1;
  for (let i = 0; i < parts.length; i += 1) {
    if (!parts[i].trim()) continue;
    seen += 1;
    if (seen === lineIndex) {
      parts[i] = replacement;
      return parts.join("\n");
    }
  }
  return text;
}
