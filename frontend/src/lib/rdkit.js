// RDKit compiled to WebAssembly: validates SMILES, draws structures and computes descriptors
// in the browser, with the same toolkit the Python backend uses.
import initRDKitModule from "@rdkit/rdkit";
import wasmUrl from "@rdkit/rdkit/RDKit_minimal.wasm?url";

let enginePromise = null;

export function loadRDKit() {
  if (!enginePromise) enginePromise = initRDKitModule({ locateFile: () => wasmUrl });
  return enginePromise;
}

const SYMBOLS = (
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr " +
  "Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu " +
  "Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn"
).split(" ");

// Ink for carbon and bonds; conventional element hues, tuned to sit with the palette.
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const ATOM_PALETTE = {
  "-1": rgb("#0c1f3d"),
  7: rgb("#2d3fb0"),
  8: rgb("#e0481c"),
  9: rgb("#16988a"),
  15: rgb("#c9660a"),
  16: rgb("#a67c00"),
  17: rgb("#1f8f48"),
  35: rgb("#8c3b1f"),
  53: rgb("#7a3fb5")
};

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
    atomColourPalette: ATOM_PALETTE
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
      const json = JSON.parse(mol.get_json());
      result = {
        valid: true,
        canonical: mol.get_smiles(),
        formula: formulaParts(json.molecules[0].atoms),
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
        },
        svg: tidySvg(mol.get_svg_with_highlights(drawOptions({ width: 640, height: 480, bondLineWidth: 2.6, baseFontSize: 0.62 })))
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
