import initRDKitModule from "@rdkit/rdkit";

let engine = null;

// RDKit in Node, the same WebAssembly the browser runs.
export async function rdkit() {
  if (!engine) engine = await initRDKitModule();
  return engine;
}

export async function parse(smiles) {
  const R = await rdkit();
  const mol = R.get_mol(smiles);
  if (!mol) throw new Error(`RDKit cannot read ${smiles}`);
  return mol;
}

export async function isValid(smiles) {
  const R = await rdkit();
  let mol = null;
  try {
    mol = R.get_mol(smiles);
    return Boolean(mol && mol.is_valid());
  } catch {
    return false;
  } finally {
    if (mol) mol.delete();
  }
}
