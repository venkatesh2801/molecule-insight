import test from "node:test";
import assert from "node:assert/strict";
import { applySwap, atomTokens, replaceLine, swapChoices, swapOptions } from "../src/lib/swap.js";
import { isValid, parse } from "./helpers.mjs";

const SAMPLES = [
  "CC(C)(c1ccc(O)cc1)c1ccc(O)cc1",
  "CC(=O)Oc1ccccc1C(=O)O",
  "CN1C=NC2=C1C(=O)N(C(=O)N2C)C",
  "ClC(Cl)(Cl)C(c1ccc(Cl)cc1)c1ccc(Cl)cc1",
  "C[C@]12CC[C@H]3[C@@H](CCC4=CC(=O)CC[C@]34C)[C@@H]1CC[C@@H]2O",
  "OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O",
  "C1CC1N%11CC%11",
  "[Na+].[Cl-]",
  "O=C(O)c1ccccc1"
];

test("the atom tokens are the atoms RDKit numbers, in the same order", async () => {
  for (const smiles of SAMPLES) {
    const mol = await parse(smiles);
    const n = JSON.parse(mol.get_json()).molecules[0].atoms.length;
    mol.delete();
    assert.equal(atomTokens(smiles).length, n, smiles);
  }
});

test("two-letter elements and bracket atoms are single tokens", () => {
  const tokens = atomTokens("ClCC[NH3+]Br");
  assert.deepEqual(tokens.map((t) => t.text), ["Cl", "C", "C", "[NH3+]", "Br"]);
  assert.deepEqual(tokens.map((t) => t.bracket), [false, false, false, true, false]);
});

test("a swap changes one token and nothing else", () => {
  assert.equal(applySwap("CC(C)(c1ccc(O)cc1)c1ccc(O)cc1", 7, "N"), "CC(C)(c1ccc(N)cc1)c1ccc(O)cc1");
  assert.equal(applySwap("CCO", 0, "Cl"), "ClCO");
  assert.equal(applySwap("ClCCO", 0, "F"), "FCCO");
});

test("bracket atoms are not offered a swap", () => {
  assert.equal(swapChoices("C[NH3+]", 1), null);
  assert.ok(swapChoices("C[NH3+]", 0));
});

test("swap options are checked with RDKit", async () => {
  const smiles = "CC(C)(c1ccc(O)cc1)c1ccc(O)cc1";
  const checks = new Map();
  for (const s of ["N", "O", "S", "F", "Cl", "Br", "C"].map((e) => applySwap(smiles, 7, e))) checks.set(s, await isValid(s));
  const isValidSync = (s) => checks.get(s) ?? false;
  const hydroxyl = swapOptions(smiles, 7, isValidSync);
  assert.deepEqual(hydroxyl.map((o) => o.element), ["C", "N", "O", "S", "F", "Cl", "Br"]);
  assert.ok(hydroxyl.find((o) => o.element === "O").current);
  assert.ok(hydroxyl.every((o) => o.valid), "any element can end a ring substituent");

  // A ring carbon (aromatic) offers aromatic elements, and a benzene carbon cannot become oxygen.
  const ring = [4, 5, 6].map((i) => ({ i, set: ["c", "n", "o", "s"].map((e) => applySwap(smiles, i, e)) }));
  for (const { set } of ring) for (const s of set) checks.set(s, await isValid(s));
  const options = swapOptions(smiles, 4, isValidSync);
  assert.deepEqual(options.map((o) => o.element), ["c", "n", "o", "s"]);
  assert.ok(options.find((o) => o.element === "n").valid, "pyridine is fine");
  assert.ok(!options.find((o) => o.element === "o").valid, "benzene with an aromatic oxygen is not");

  // Fluorine cannot take two bonds: a chain carbon with two neighbours cannot become F or Cl.
  const chain = "CCC";
  for (const e of ["C", "N", "O", "S", "F", "Cl", "Br"]) checks.set(applySwap(chain, 1, e), await isValid(applySwap(chain, 1, e)));
  const mid = swapOptions(chain, 1, isValidSync);
  assert.ok(!mid.find((o) => o.element === "F").valid);
  assert.ok(mid.find((o) => o.element === "N").valid);
});

test("replacing one line of several keeps the others", () => {
  const text = "CCO\n\n  c1ccccc1  \nCCN";
  assert.equal(replaceLine(text, 1, "c1ccncc1"), "CCO\n\nc1ccncc1\nCCN".replace("\n\nc1", "\n\nc1"));
  assert.equal(replaceLine(text, 0, "CCS"), "CCS\n\n  c1ccccc1  \nCCN");
  assert.equal(replaceLine(text, 5, "X"), text);
});
