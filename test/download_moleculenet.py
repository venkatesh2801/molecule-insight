import deepchem as dc
import pandas as pd
import os

os.makedirs("data/raw", exist_ok=True)


def save_dataset(dataset, filename):
    smiles = dataset.ids
    y = dataset.y
    tasks = dataset.tasks

    df = pd.DataFrame(y, columns=tasks)
    df.insert(0, "smiles", smiles)

    # Remove rows with all NaN targets (important for Tox21)
    df = df.dropna(how="all", subset=tasks)

    df.to_csv(filename, index=False)
    print(f"Saved {filename} | Shape: {df.shape}")


# =========================
# ✅ FreeSolv (REGRESSION)
# =========================
try:
    print("Downloading FreeSolv...")
    tasks, datasets, _ = dc.molnet.load_freesolv(reload=True)
    train, val, test = datasets

    freesolv_all = dc.data.DiskDataset.merge([train, val, test])
    save_dataset(freesolv_all, "data/raw/freesolv.csv")

except Exception as e:
    print("❌ FreeSolv failed:", e)


# =========================
# ✅ Tox21 (CLASSIFICATION)
# =========================
try:
    print("Downloading Tox21...")
    tasks, datasets, _ = dc.molnet.load_tox21(reload=True)
    train, val, test = datasets

    tox21_all = dc.data.DiskDataset.merge([train, val, test])
    save_dataset(tox21_all, "data/raw/tox21.csv")

except Exception as e:
    print("❌ Tox21 failed:", e)