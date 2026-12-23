"""import pandas as pd
from rdkit import Chem
from sklearn.model_selection import train_test_split
import os

RAW_DIR = "data/raw"
OUT_DIR = "data/processed"
os.makedirs(OUT_DIR, exist_ok=True)

def valid_smiles(s):
    return Chem.MolFromSmiles(s) is not None

def process(name, target):
    df = pd.read_csv(f"{RAW_DIR}/{name}.csv")

    # Keep ONLY smiles + target
    df = df[["smiles", target]]

    df = df.dropna(subset=["smiles", target])
    df = df[df["smiles"].apply(valid_smiles)]

    train, temp = train_test_split(df, test_size=0.2, random_state=42)
    val, test = train_test_split(temp, test_size=0.5, random_state=42)

    train.to_csv(f"{OUT_DIR}/{name}_train.csv", index=False)
    val.to_csv(f"{OUT_DIR}/{name}_val.csv", index=False)
    test.to_csv(f"{OUT_DIR}/{name}_test.csv", index=False)

    print(f"{name} done")


if __name__ == "__main__":
    process("esol", "measured log solubility in mols per litre")
    process("lipophilicity", "exp")"""

import pandas as pd
from rdkit import Chem
from sklearn.model_selection import train_test_split
import os

RAW_DIR = "main/data/raw"
OUT_DIR = "main/data/processed"
os.makedirs(OUT_DIR, exist_ok=True)


def valid_smiles(s):
    return Chem.MolFromSmiles(s) is not None


# =========================
# ✅ REGRESSION DATASETS
# =========================
def process_regression(name, target, rename_target=None):
    df = pd.read_csv(f"{RAW_DIR}/{name}.csv")

    # Rename column if needed (FreeSolv)
    if rename_target:
        df.rename(columns={target: rename_target}, inplace=True)
        target = rename_target

    # Keep only required columns
    df = df[["smiles", target]]

    # Clean
    df = df.dropna(subset=["smiles", target])
    df = df[df["smiles"].apply(valid_smiles)]

    # Split
    train, temp = train_test_split(df, test_size=0.2, random_state=42)
    val, test = train_test_split(temp, test_size=0.5, random_state=42)

    # Save
    train.to_csv(f"{OUT_DIR}/{name}_train.csv", index=False)
    val.to_csv(f"{OUT_DIR}/{name}_val.csv", index=False)
    test.to_csv(f"{OUT_DIR}/{name}_test.csv", index=False)

    print(f"✅ {name} (regression) done | Shape: {df.shape}")


# =========================
# ⚠️ MULTI-LABEL (Tox21)
# =========================
def process_tox21():
    name = "tox21"
    df = pd.read_csv(f"{RAW_DIR}/{name}.csv")

    # All columns except smiles are targets
    target_cols = df.columns[1:]

    # Remove rows where ALL targets are NaN
    df = df.dropna(how="all", subset=target_cols)

    # NOTE: do NOT fillna(0). An empty cell means "assay not run", not
    # "non-toxic". Chemprop reads blank cells as missing and masks them in
    # the loss.

    # Validate SMILES
    df = df[df["smiles"].apply(valid_smiles)]

    # Split
    train, temp = train_test_split(df, test_size=0.2, random_state=42)
    val, test = train_test_split(temp, test_size=0.5, random_state=42)

    # Save
    train.to_csv(f"{OUT_DIR}/{name}_train.csv", index=False)
    val.to_csv(f"{OUT_DIR}/{name}_val.csv", index=False)
    test.to_csv(f"{OUT_DIR}/{name}_test.csv", index=False)

    print(f"✅ tox21 (multi-label classification) done | Shape: {df.shape}")


# =========================
# 🚀 MAIN
# =========================
if __name__ == "__main__":
    # Existing
    #process_regression("esol", "measured log solubility in mols per litre")
    #process_regression("lipophilicity", "exp")

    # NEW
    process_regression("freesolv", "hydration_energy")
    process_tox21()