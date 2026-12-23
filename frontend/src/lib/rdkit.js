// RDKit compiled to WebAssembly: validates SMILES, draws structures and computes descriptors
// in the browser, with the same toolkit the Python backend uses.
import initRDKitModule from "@rdkit/rdkit";
import wasmUrl from "@rdkit/rdkit/RDKit_minimal.wasm?url";
import { SYMBOLS, readMolecule } from "./skeleton";

let enginePromise = null;

export function loadRDKit() {
  if (!enginePromise) enginePromise = initRDKitModule({ locateFile: () => wasmUrl });
  return enginePromise;
}

// Thumbnails only: every label in ink, so the small drawings read as one family with the plate. RDKit colours
// oxygen red and nitrogen blue unless each element is given a colour, so all of them are listed.
const INK = [0.055, 0.106, 0.2];
const ALL_INK = Object.fromEntries(["-1", ...Array.from({ length: 118 }, (_, i) => String(i + 1))].map((z) => [z, INK]));

function drawOptions({ width, height, bondLineWidth, baseFontSize }) {
  return JSON.stringify({
    width,
    height,
    bondLineWidth,
    baseFontSize,
    padding: 0.06,
    multipleBondOffset: 0.16,
    clearBackground: false,
    backgroundColour: [1, 1, 1, 0],
    atomColourPalette: ALL_INK,
    symbolColour: INK
  });
}

function tidySvg(svg) {
  return svg
    .replace(/<\?xml[^>]*\?>\s*/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/width='\d+px'\s+height='\d+px'\s+viewBox/, "viewBox")
    .replace(/<svg /, "<svg preserveAspectRatio='xMidYMid meet' ");
}

// Hill order: C, H, then alphabetical; no carbon means plain alphabetical.
function formulaParts(atoms) {
  const counts = {};
  const add = (symbol, n) => {
    counts[symbol] = (counts[symbol] || 0) + n;
  };
  for (const atom of atoms) {
    add(SYMBOLS[(atom.z ?? 6) - 1] ?? "?", 1);
    if (atom.impHs) add("H", atom.impHs);
  }
  const symbols = Object.keys(counts);
  const order = counts.C
    ? ["C", ...(counts.H ? ["H"] : []), ...symbols.filter((s) => s !== "C" && s !== "H").sort()]
    : symbols.sort();
  return order.map((s) => [s, counts[s]]);
}

const cache = new Map();

export function analyse(rdkit, smiles) {
  const key = smiles;
  if (cache.has(key)) return cache.get(key);

  let result = { valid: false };
  let mol = null;
  try {
    mol = rdkit.get_mol(smiles);
    if (mol && mol.is_valid()) {
      const descriptors = JSON.parse(mol.get_descriptors());
      const canonical = mol.get_smiles();
      const { atoms, skeleton } = readMolecule(mol);
      result = {
        valid: true,
        smiles,
        canonical,
        formula: formulaParts(atoms),
        // One entry per atom in the order of the SMILES, the order explanations use.
        symbols: skeleton.atoms.map((atom) => atom.symbol),
        skeleton,
        weight: descriptors.amw,
        descriptors: {
          clogp: descriptors.CrippenClogP,
          tpsa: descriptors.tpsa,
          hbd: descriptors.NumHBD,
          hba: descriptors.NumHBA,
          rotatable: descriptors.NumRotatableBonds,
          rings: descriptors.NumRings,
          heavy: descriptors.NumHeavyAtoms,
          fsp3: descriptors.FractionCSP3
        }
      };
    }
  } catch {
    result = { valid: false };
  } finally {
    if (mol) mol.delete();
  }
  cache.set(key, result);
  return result;
}

// Whether RDKit can read a SMILES string as a molecule. Cheap: no drawing, no descriptors.
export function readable(rdkit, smiles) {
  let mol = null;
  try {
    mol = rdkit.get_mol(smiles);
    return Boolean(mol && mol.is_valid());
  } catch {
    return false;
  } finally {
    if (mol) mol.delete();
  }
}

const thumbCache = new Map();

export function thumbnail(rdkit, smiles) {
  if (thumbCache.has(smiles)) return thumbCache.get(smiles);
  let svg = "";
  let mol = null;
  try {
    mol = rdkit.get_mol(smiles);
    if (mol && mol.is_valid()) {
      svg = tidySvg(mol.get_svg_with_highlights(drawOptions({ width: 160, height: 120, bondLineWidth: 1.8, baseFontSize: 0.7 })));
    }
  } finally {
    if (mol) mol.delete();
  }
  thumbCache.set(smiles, svg);
  return svg;
}
