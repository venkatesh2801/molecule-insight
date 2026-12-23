import test from "node:test";
import assert from "node:assert/strict";
import { bondPath, readMolecule, VIEW } from "../src/lib/skeleton.js";
import { parse } from "./helpers.mjs";

async function skeletonOf(smiles) {
  const mol = await parse(smiles);
  try {
    return readMolecule(mol);
  } finally {
    mol.delete();
  }
}

const positions = (sk) => Float64Array.from(sk.atoms.flatMap((a) => [a.home.x, a.home.y]));
const text = (label) => label.runs.map((r) => r.text).join("");
const segments = (d) => (d.match(/M/g) || []).length;

test("atoms keep the order of the SMILES string and sit inside the drawing", async () => {
  const { atoms, skeleton } = await skeletonOf("CC(C)(c1ccc(O)cc1)c1ccc(O)cc1");
  assert.equal(skeleton.n, 17);
  assert.equal(atoms.length, 17);
  assert.equal(skeleton.atoms.map((a) => a.symbol).join(""), "CCCCCCCOCCCCCCOCC");
  for (const a of skeleton.atoms) {
    assert.ok(a.home.x > 0 && a.home.x < VIEW.width, `x of atom ${a.i}`);
    assert.ok(a.home.y > 0 && a.home.y < VIEW.height, `y of atom ${a.i}`);
  }
});

test("carbons are corners, hetero atoms carry labels with their hydrogens", async () => {
  const { skeleton } = await skeletonOf("Oc1ccccc1");
  const labels = skeleton.atoms.map((a) => (a.label ? text(a.label) : null));
  assert.equal(labels.filter(Boolean).length, 1);
  assert.match(labels[0], /^(OH|HO)$/);
});

test("hydrogens go on the side away from the neighbour", async () => {
  const { skeleton } = await skeletonOf("CCO");
  const o = skeleton.atoms[2];
  const c = skeleton.atoms[1];
  const label = text(o.label);
  if (c.home.x > o.home.x) assert.equal(label, "HO");
  else assert.equal(label, "OH");
});

test("charges are written, and a charged carbon keeps its label", async () => {
  const { skeleton } = await skeletonOf("[NH3+]CC(=O)[O-]");
  assert.match(text(skeleton.atoms[0].label), /N/);
  assert.ok(text(skeleton.atoms[0].label).includes("+"));
  assert.ok(text(skeleton.atoms[4].label).includes("\u2212"));
  const lone = await skeletonOf("[CH3-]");
  assert.ok(lone.skeleton.atoms[0].label, "an atom with no bonds is always labelled");
});

test("rings: benzene has one ring and its double bonds are drawn as two lines", async () => {
  const { skeleton } = await skeletonOf("c1ccccc1");
  assert.equal(skeleton.rings.length, 1);
  assert.equal(skeleton.rings[0].length, 6);
  const pos = positions(skeleton);
  const doubles = skeleton.bonds.filter((b) => b.order === 2);
  assert.equal(doubles.length, 3);
  for (const b of doubles) assert.equal(segments(bondPath(skeleton, pos, b.i)), 2);
  for (const b of skeleton.bonds.filter((x) => x.order === 1)) assert.equal(segments(bondPath(skeleton, pos, b.i)), 1);
});

test("the second line of a ring double bond lies inside the ring", async () => {
  const { skeleton } = await skeletonOf("c1ccccc1");
  const pos = positions(skeleton);
  let cx = 0;
  let cy = 0;
  for (const k of skeleton.rings[0]) {
    cx += pos[2 * k] / 6;
    cy += pos[2 * k + 1] / 6;
  }
  for (const b of skeleton.bonds.filter((x) => x.order === 2)) {
    const [axis, inner] = bondPath(skeleton, pos, b.i).split("M").filter(Boolean).map((s) => s.split("L").flatMap((p) => p.split(" ").map(Number)));
    const mid = (l) => [(l[0] + l[2]) / 2, (l[1] + l[3]) / 2];
    const [mx, my] = mid(axis);
    const [ix, iy] = mid(inner);
    assert.ok(Math.hypot(ix - cx, iy - cy) < Math.hypot(mx - cx, my - cy), "inner line is nearer the centre");
  }
});

test("triple bonds are three lines and a carbonyl is a centred pair", async () => {
  const alkyne = await skeletonOf("CC#N");
  const pos = positions(alkyne.skeleton);
  const triple = alkyne.skeleton.bonds.find((b) => b.order === 3);
  assert.equal(segments(bondPath(alkyne.skeleton, pos, triple.i)), 3);
  const ketone = await skeletonOf("CC(=O)C");
  const posK = positions(ketone.skeleton);
  const double = ketone.skeleton.bonds.find((b) => b.order === 2);
  assert.equal(segments(bondPath(ketone.skeleton, posK, double.i)), 2);
});

test("bond lines stop short of labels and never produce NaN", async () => {
  for (const smiles of ["CCO", "OC(=O)C(F)(F)F", "c1ccncc1", "C[N+](C)(C)C", "[Na+].[Cl-]", "C", "C1CC2CCC1C2", "CS(=O)(=O)Nc1ccc(Cl)cc1"]) {
    const { skeleton } = await skeletonOf(smiles);
    const pos = positions(skeleton);
    skeleton.bonds.forEach((b) => {
      const d = bondPath(skeleton, pos, b.i);
      assert.ok(!d.includes("NaN"), `${smiles} bond ${b.i}`);
    });
  }
  const { skeleton } = await skeletonOf("CCO");
  const pos = positions(skeleton);
  const [x1, y1, x2, y2] = bondPath(skeleton, pos, 1).slice(1).split("L").flatMap((p) => p.split(" ").map(Number));
  const o = skeleton.atoms[2].home;
  const endGap = Math.min(Math.hypot(x1 - o.x, y1 - o.y), Math.hypot(x2 - o.x, y2 - o.y));
  assert.ok(endGap > skeleton.fontSize * 0.5, "the bond ends outside the label");
});

test("a large molecule is scaled to fit and keeps proportions", async () => {
  const { skeleton } = await skeletonOf("CC(=O)Oc1ccccc1C(=O)O");
  const small = await skeletonOf("CCO");
  assert.ok(skeleton.bondLength <= small.skeleton.bondLength + 1e-9);
  assert.ok(skeleton.bondLength > 20);
});
