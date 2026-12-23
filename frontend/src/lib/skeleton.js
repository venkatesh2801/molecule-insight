// Skeletal drawing of a molecule: labels, bond geometry and rings, built from the atoms, bonds and 2D coordinates
// that RDKit reports. Pure functions, so they run the same in the browser and in the tests.

export const SYMBOLS = (
  "H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr " +
  "Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu " +
  "Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn"
).split(" ");

export const VIEW = { width: 640, height: 480 };
const MAX_BOND = 76; // longest bond, in drawing units, for a molecule that has room to spare
const PAD_X = 76;
const PAD_Y = 64;

// Advance widths in em for the glyphs a label can hold (Archivo, weight 600). Close enough to centre a label on its atom.
const ADVANCE = {
  A: 0.7, B: 0.67, C: 0.7, D: 0.74, E: 0.6, F: 0.56, G: 0.74, H: 0.76, I: 0.3, K: 0.67, L: 0.55, M: 0.9, N: 0.76, O: 0.79,
  P: 0.63, R: 0.66, S: 0.64, T: 0.59, U: 0.74, V: 0.68, W: 1, X: 0.67, Y: 0.66, Z: 0.62,
  a: 0.58, b: 0.62, c: 0.54, d: 0.62, e: 0.58, f: 0.35, g: 0.62, h: 0.6, i: 0.27, l: 0.27, m: 0.9, n: 0.6, o: 0.6, p: 0.62,
  r: 0.4, s: 0.5, t: 0.37, u: 0.6
};
const DIGIT = 0.6;
const SIGN = 0.6;
const SMALL = 0.72; // size of subscripts and superscripts relative to the label

function advance(text) {
  let w = 0;
  for (const ch of text) w += /\d/.test(ch) ? DIGIT : ch === "+" || ch === "\u2212" ? SIGN : ADVANCE[ch] ?? 0.62;
  return w;
}

/**
 * The label of one atom, or null when the atom is drawn as a plain corner (an uncharged carbon with bonds).
 * Positions are relative to the atom and in drawing units, with the element symbol centred on the atom.
 * `dirX` is the horizontal direction of the atom's only neighbour: hydrogens are written on the side away from it
 * ("HO" at the left end of a chain, "OH" at the right end).
 */
export function makeLabel({ symbol, charge = 0, hydrogens = 0, degree, dirX = 0, isotope = 0 }, fontSize) {
  if (symbol === "C" && charge === 0 && degree > 0 && !isotope) return null;

  const fs = fontSize;
  const small = fs * SMALL;
  const before = hydrogens > 0 && degree === 1 && dirX > 0.2; // the neighbour is on the right, so the hydrogens go left
  const sign = charge === 0 ? "" : `${Math.abs(charge) > 1 ? Math.abs(charge) : ""}${charge > 0 ? "+" : "\u2212"}`;

  const hydrogenParts = () =>
    hydrogens ? [{ text: "H", size: fs, y: 0 }, ...(hydrogens > 1 ? [{ text: String(hydrogens), size: small, y: fs * 0.2 }] : [])] : [];
  const parts = [];
  if (before) parts.push(...hydrogenParts());
  if (isotope) parts.push({ text: String(isotope), size: small, y: -fs * 0.42 });
  const symbolAt = parts.length;
  parts.push({ text: symbol, size: fs, y: 0 });
  if (!before) parts.push(...hydrogenParts());
  if (sign) parts.push({ text: sign, size: small, y: -fs * 0.42, gap: fs * 0.05 });

  let x = 0;
  const runs = parts.map((part) => {
    x += part.gap ?? 0;
    const run = { text: part.text, size: part.size, x, y: part.y };
    x += advance(part.text) * part.size;
    return run;
  });
  const shift = -(runs[symbolAt].x + (advance(symbol) * fs) / 2);
  runs.forEach((run) => {
    run.x += shift;
  });
  const pad = fs * 0.12;
  return { runs, baseline: fs * 0.36, rect: { l: -runs[0].x + pad, r: x + shift + pad, u: fs * 0.62, d: fs * 0.62 } };
}

// Shortest cycle through each bond (a smallest-rings set). Returns the rings and, per bond, the ring it is drawn inside.
function findRings(n, bonds) {
  const adj = Array.from({ length: n }, () => []);
  bonds.forEach((b, i) => {
    adj[b.a].push([b.b, i]);
    adj[b.b].push([b.a, i]);
  });
  const rings = new Map();
  const ringOfBond = new Array(bonds.length).fill(null);
  bonds.forEach((bond, skip) => {
    const parent = new Map([[bond.a, null]]);
    const queue = [bond.a];
    for (let head = 0; head < queue.length && !parent.has(bond.b); head += 1) {
      const u = queue[head];
      for (const [v, edge] of adj[u]) {
        if (edge === skip || parent.has(v)) continue;
        parent.set(v, u);
        queue.push(v);
      }
    }
    if (!parent.has(bond.b)) return;
    const ring = [];
    for (let at = bond.b; at !== null; at = parent.get(at)) ring.push(at);
    const key = [...ring].sort((p, q) => p - q).join(",");
    if (!rings.has(key)) rings.set(key, ring);
    ringOfBond[skip] = rings.get(key);
  });
  return { rings: [...rings.values()], ringOfBond };
}

/**
 * @param atoms   RDKit JSON atoms: { z, chg, impHs, isotope } with defaults of 6, 0, 0, 0
 * @param bonds   RDKit JSON bonds: { atoms: [a, b], bo } with a default order of 1
 * @param coords  one [x, y] per atom, y pointing up, in RDKit units
 */
export function buildSkeleton({ atoms, bonds, coords }) {
  const n = atoms.length;
  const links = bonds.map((b) => ({ a: b.atoms[0], b: b.atoms[1], order: b.bo ?? 1 }));
  const neighbours = Array.from({ length: n }, () => []);
  links.forEach((b) => {
    neighbours[b.a].push(b.b);
    neighbours[b.b].push(b.a);
  });

  // Native bond length: the median over bonds, or 1.5 for a molecule without bonds.
  const lengths = links.map((b) => Math.hypot(coords[b.a][0] - coords[b.b][0], coords[b.a][1] - coords[b.b][1])).sort((p, q) => p - q);
  const native = lengths.length ? lengths[Math.floor(lengths.length / 2)] || 1.5 : 1.5;
  const xs = coords.map((c) => c[0]);
  const ys = coords.map((c) => c[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const fit = Math.min((VIEW.width - 2 * PAD_X) / Math.max(maxX - minX, 1e-6), (VIEW.height - 2 * PAD_Y) / Math.max(maxY - minY, 1e-6));
  const scale = Math.min(MAX_BOND / native, fit);
  const bondLength = scale * native;
  const fontSize = bondLength * 0.35;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const home = coords.map(([x, y]) => ({ x: VIEW.width / 2 + (x - midX) * scale, y: VIEW.height / 2 - (y - midY) * scale }));

  const facts = atoms.map((atom, i) => ({
    i,
    z: atom.z ?? 6,
    symbol: SYMBOLS[(atom.z ?? 6) - 1] ?? "?",
    charge: atom.chg ?? 0,
    hydrogens: atom.impHs ?? 0,
    isotope: atom.isotope ?? 0,
    degree: neighbours[i].length,
    neighbours: neighbours[i]
  }));
  const { rings, ringOfBond } = findRings(n, links);
  const drawnBonds = links.map((b, i) => ({ ...b, i, ring: ringOfBond[i] }));
  return place({ n, bondLength, fontSize, atoms: facts, bonds: drawnBonds, rings, view: VIEW }, home);
}

// Put the atoms of a skeleton at `home`, and write each label for that arrangement.
function place(sk, home) {
  const atoms = sk.atoms.map((a) => {
    const only = a.degree === 1 ? home[a.neighbours[0]] : null;
    const dirX = only ? Math.sign(only.x - home[a.i].x) * Math.min(1, Math.abs(only.x - home[a.i].x) / (sk.bondLength * 0.35)) : 0;
    const label = makeLabel({ symbol: a.symbol, charge: a.charge, hydrogens: a.hydrogens, degree: a.degree, dirX, isotope: a.isotope }, sk.fontSize);
    return { ...a, label, home: home[a.i] };
  });
  return { ...sk, atoms };
}

/** The same skeleton with its atoms put at the places of another one: a swapped atom keeps the pose of the drawing. */
export function rehome(sk, home) {
  return place(sk, home);
}

/** True when two skeletons join the same atoms by bonds, whatever the bond orders. */
export function sameGraph(a, b) {
  if (!a || !b || a.n !== b.n || a.bonds.length !== b.bonds.length) return false;
  const key = (bond) => (bond.a < bond.b ? `${bond.a}-${bond.b}` : `${bond.b}-${bond.a}`);
  const mine = new Set(a.bonds.map(key));
  return b.bonds.every((bond) => mine.has(key(bond)));
}

// ---- Bond geometry ---------------------------------------------------------------------------------------------

// Distance from an atom's centre, along the unit direction (ux, uy), to the edge of its label, plus a small gap.
function clearance(label, ux, uy, gap) {
  if (!label) return 0;
  const { l, r, u, d } = label.rect;
  const tx = ux > 1e-6 ? r / ux : ux < -1e-6 ? l / -ux : Infinity;
  const ty = uy > 1e-6 ? d / uy : uy < -1e-6 ? u / -uy : Infinity;
  return Math.min(tx, ty) + gap;
}

const f = (v) => (Math.round(v * 100) / 100).toString();
const line = (x1, y1, x2, y2) => `M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`;

/**
 * The SVG path data of bond `index` for the atoms at `pos` (a flat [x0, y0, x1, y1, ...] array). Double bonds in a
 * ring put the second line inside the ring; other double bonds put it on the side of the substituents, or centre
 * the pair when there are none (a carbonyl, ethene). Triple bonds are three lines. Lines stop at atom labels.
 */
export function bondPath(sk, pos, index) {
  const bond = sk.bonds[index];
  const A = sk.atoms[bond.a];
  const B = sk.atoms[bond.b];
  const ax = pos[2 * bond.a];
  const ay = pos[2 * bond.a + 1];
  const bx = pos[2 * bond.b];
  const by = pos[2 * bond.b + 1];
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return "";
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const gap = sk.bondLength * 0.06;
  const cutA = clearance(A.label, ux, uy, gap);
  const cutB = clearance(B.label, -ux, -uy, gap);
  if (cutA + cutB >= len - 2) return "";
  const off = sk.bondLength * 0.17;

  // One line parallel to the bond, `side` units to the left of it, shortened by `inset` at both ends.
  const run = (side, inset = 0) => line(ax + ux * (cutA + inset) + nx * side, ay + uy * (cutA + inset) + ny * side, bx - ux * (cutB + inset) + nx * side, by - uy * (cutB + inset) + ny * side);

  if (bond.order === 1) return run(0);
  if (bond.order >= 3) return `${run(0)}${run(off)}${run(-off)}`;
  if (bond.order !== 2) return run(0);

  if (bond.ring) {
    let cx = 0;
    let cy = 0;
    for (const k of bond.ring) {
      cx += pos[2 * k];
      cy += pos[2 * k + 1];
    }
    cx /= bond.ring.length;
    cy /= bond.ring.length;
    const side = (cx - (ax + bx) / 2) * nx + (cy - (ay + by) / 2) * ny >= 0 ? off : -off;
    return `${run(0)}${run(side, off * 0.9)}`;
  }

  // Not in a ring: lean towards the side where the substituents are.
  let lean = 0;
  for (const [atom, other] of [[bond.a, bond.b], [bond.b, bond.a]]) {
    for (const k of sk.atoms[atom].neighbours) {
      if (k === other) continue;
      lean += (pos[2 * k] - pos[2 * atom]) * nx + (pos[2 * k + 1] - pos[2 * atom + 1]) * ny;
    }
  }
  if (Math.abs(lean) < sk.bondLength * 0.15) return `${run(off / 2)}${run(-off / 2)}`;
  return `${run(0)}${run(lean > 0 ? off : -off, off * 0.5)}`;
}

/** Lay out an RDKit molecule in 2D and read it: the JSON atoms (SMILES order) and the skeleton to draw. */
export function readMolecule(mol) {
  mol.set_new_coords(true);
  mol.normalize_depiction(1);
  mol.straighten_depiction(true);
  const json = JSON.parse(mol.get_json()).molecules[0];
  const atoms = json.atoms;
  const skeleton = buildSkeleton({ atoms, bonds: json.bonds ?? [], coords: json.conformers[0].coords });
  return { atoms, skeleton };
}
