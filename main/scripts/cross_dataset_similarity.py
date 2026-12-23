"""How close is each ESOL test molecule to the AqSolDB training set, and does error depend on it?

Run after cross_dataset.py (reads its saved Chemprop predictions):

    python main/scripts/cross_dataset_similarity.py
"""
import glob
import os
import sys

import numpy as np
import pandas as pd
from rdkit import Chem, DataStructs
from rdkit.Chem import rdFingerprintGenerator

sys.path.insert(0, os.path.dirname(__file__))
from cross_dataset import TARGET, connectivity_key, load_aqsoldb  # noqa: E402
from datasets import load_clean  # noqa: E402

OUT_MD = os.path.join("results", "cross_dataset_similarity.md")
BINS = [0.0, 0.4, 0.6, 0.8, 1.01]
LABELS = ["<0.4", "0.4-0.6", "0.6-0.8", ">=0.8"]


def main():
    aq, esol = load_aqsoldb(), load_clean("esol")
    aq["key"] = aq["smiles"].map(connectivity_key)
    esol["key"] = esol["smiles"].map(connectivity_key)
    train = aq[~aq["key"].isin(set(esol["key"]))]

    gen = rdFingerprintGenerator.GetMorganGenerator(radius=2, fpSize=2048)
    fp = lambda s: gen.GetFingerprint(Chem.MolFromSmiles(s))  # noqa: E731
    train_fps = [fp(s) for s in train["smiles"]]
    max_sim = np.array([max(DataStructs.BulkTanimotoSimilarity(fp(s), train_fps)) for s in esol["smiles"]])
    esol["max_sim"] = max_sim
    esol["bin"] = pd.cut(max_sim, BINS, labels=LABELS, right=False)

    files = sorted(glob.glob("runs/eval/aq2esol_external_*/out/model_0/test_predictions.csv"))
    errs = []
    for f in files:
        p = pd.read_csv(f)
        assert (p["smiles"].values == esol["smiles"].values).all()
        errs.append((p[TARGET].values - esol[TARGET].values) ** 2)
    esol["sq_err"] = np.mean(errs, axis=0)  # mean squared error over seeds, per molecule

    lines = [
        "# ESOL test molecules vs the AqSolDB training set (overlap removed)",
        "",
        f"Chemprop predictions from {len(files)} seeds; squared error averaged over seeds per molecule. "
        "Similarity = max Tanimoto (Morgan r=2, 2048 bits) to any training molecule.",
        "",
        f"Median max-similarity: {np.median(max_sim):.2f}. Share of ESOL with max-similarity >= 0.8: {(max_sim >= 0.8).mean() * 100:.1f}%.",
        "",
        "| Max similarity to training | ESOL molecules | RMSE (log10 mol/L) |",
        "| --- | --- | --- |",
    ]
    for lab, g in esol.groupby("bin", observed=True):
        lines.append(f"| {lab} | {len(g)} | {np.sqrt(g['sq_err'].mean()):.3f} |")
    lines.append(f"| all | {len(esol)} | {np.sqrt(esol['sq_err'].mean()):.3f} |")
    with open(OUT_MD, "w") as fh:
        fh.write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
