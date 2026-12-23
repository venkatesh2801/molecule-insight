"""Download FreeSolv and Tox21 from the MoleculeNet source files.

Why not DeepChem's loaders?  ``load_freesolv`` z-scores the targets and returns
the transformer that undoes it; the old script threw that transformer away, so
the CSV held normalised values (std ~1) instead of kcal/mol.  ``load_tox21``
returns the measured-label mask (``dataset.w``) separately; the old script
dropped it, so untested assays were written as 0 (negative).

Reading the original files avoids both traps: units stay in kcal/mol and
unmeasured Tox21 labels stay empty.  Run from the repository root:

    python test/download_moleculenet.py
"""
import os

import pandas as pd

BASE = "https://deepchemdata.s3-us-west-1.amazonaws.com/datasets"
RAW_DIR = "main/data/raw"

TOX21_TASKS = [
    "NR-AR", "NR-AR-LBD", "NR-AhR", "NR-Aromatase", "NR-ER", "NR-ER-LBD",
    "NR-PPAR-gamma", "SR-ARE", "SR-ATAD5", "SR-HSE", "SR-MMP", "SR-p53",
]


def describe(df, cols, title):
    print(f"\n{title}  shape={df.shape}")
    print(df[cols].agg(["min", "max", "mean", "std"]).T.round(3).to_string())
    print("missing %:", (df[cols].isna().mean() * 100).round(1).to_dict())


def main():
    os.makedirs(RAW_DIR, exist_ok=True)

    # FreeSolv: experimental hydration free energy, kcal/mol
    fs = pd.read_csv(f"{BASE}/SAMPL.csv")
    fs = fs.rename(columns={"expt": "hydration_energy"})
    fs = fs[["smiles", "hydration_energy"]]
    describe(fs, ["hydration_energy"], "FreeSolv (kcal/mol)")
    fs.to_csv(f"{RAW_DIR}/freesolv.csv", index=False)

    # Tox21: 0/1 labels, NaN where the compound was not tested on that assay
    tox = pd.read_csv(f"{BASE}/tox21.csv.gz")
    tox = tox[["smiles"] + TOX21_TASKS]
    describe(tox, TOX21_TASKS, "Tox21 (0/1, NaN = not measured)")
    tox.to_csv(f"{RAW_DIR}/tox21.csv", index=False)


if __name__ == "__main__":
    main()
