"""Train on AqSolDB, test on ESOL, with ESOL overlap removed from training.

AqSolDB was merged from nine public sources and ESOL (Delaney) is one of them,
so naively training on AqSolDB and testing on ESOL leaks the test molecules.
This script measures the overlap by InChIKey connectivity block (first 14
characters, ignores stereochemistry and charge/isotope layers) and reports:

- external: AqSolDB minus every molecule that is also in ESOL  -> all of ESOL
- leaky:    all of AqSolDB, overlap included                   -> all of ESOL

Same units for both datasets (log10 mol/L). Run from the repository root:

    python main/scripts/download_aqsoldb.py
    python main/scripts/cross_dataset.py --seeds 0 1 2 3 4
"""
from __future__ import annotations

import argparse
import os
import sys
import time

import numpy as np
import pandas as pd
from rdkit import Chem
from rdkit.Chem import inchi
from sklearn.model_selection import train_test_split

sys.path.insert(0, os.path.dirname(__file__))
from datasets import DATASETS, RAW_DIR, load_clean  # noqa: E402
from run_eval import baseline_mean, run_chemprop, run_rf, score  # noqa: E402

TARGET = DATASETS["esol"].targets[0]
OUT_CSV = os.path.join("results", "cross_dataset.csv")
OUT_MD = os.path.join("results", "cross_dataset.md")


def connectivity_key(smiles: str) -> str:
    return inchi.MolToInchiKey(Chem.MolFromSmiles(smiles))[:14]


def load_aqsoldb() -> pd.DataFrame:
    df = pd.read_csv(os.path.join(RAW_DIR, "aqsoldb.csv"))[["smiles", "logS"]]
    df["smiles"] = df["smiles"].astype(str).str.strip()
    df = df[df["smiles"].map(lambda s: Chem.MolFromSmiles(s) is not None)]
    df = df.dropna(subset=["logS"]).rename(columns={"logS": TARGET})
    return df.reset_index(drop=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seeds", nargs="+", type=int, default=[0, 1, 2, 3, 4])
    ap.add_argument("--leaky-seeds", nargs="+", type=int, default=[0, 1, 2])
    args = ap.parse_args()

    ds = DATASETS["esol"]
    aq, esol = load_aqsoldb(), load_clean("esol")
    aq["key"] = aq["smiles"].map(connectivity_key)
    esol["key"] = esol["smiles"].map(connectivity_key)
    overlap = aq["key"].isin(set(esol["key"]))
    print(f"AqSolDB n={len(aq)}  ESOL n={len(esol)}")
    print(f"AqSolDB molecules also in ESOL: {overlap.sum()}  "
          f"ESOL molecules also in AqSolDB: {esol['key'].isin(set(aq['key'])).sum()} "
          f"({100 * esol['key'].isin(set(aq['key'])).mean():.1f}% of ESOL)")
    for name, d in (("AqSolDB", aq), ("ESOL", esol)):
        print(f"{name} target (log10 mol/L):", d[TARGET].agg(["min", "max", "mean", "std"]).round(2).to_dict())

    test = esol[["smiles", TARGET]]
    variants = {"external": (aq[~overlap], args.seeds), "leaky": (aq, args.leaky_seeds)}

    os.makedirs("results", exist_ok=True)
    rows = pd.read_csv(OUT_CSV).to_dict("records") if os.path.exists(OUT_CSV) else []
    have = {(r["variant"], r["seed"], r["model"]) for r in rows}

    for variant, (train_all, seeds) in variants.items():
        train_all = train_all[["smiles", TARGET]].reset_index(drop=True)
        for seed in seeds:
            tr, va = train_test_split(train_all, test_size=0.1, random_state=seed)
            jobs = [("train_mean", lambda: baseline_mean(ds, tr, test)),
                    ("rf_morgan", lambda: run_rf(ds, tr, test, seed)),
                    ("chemprop", lambda: run_chemprop(ds, tr, va, test, seed, f"aq2esol_{variant}_{seed}"))]
            for model, fn in jobs:
                if (variant, seed, model) in have:
                    continue
                t0 = time.time()
                value = score(ds, test[ds.targets], fn())
                rows.append(dict(variant=variant, seed=seed, model=model, rmse=value,
                                 n_train=len(tr) + len(va), n_test=len(test)))
                pd.DataFrame(rows).to_csv(OUT_CSV, index=False)
                print(f"{variant:9s} seed={seed} {model:10s} rmse={value:.4f} ({time.time() - t0:.0f}s)", flush=True)

    res = pd.DataFrame(rows)
    ref = pd.read_csv(os.path.join("results", "eval_results.csv"))
    ref = ref[(ref["dataset"] == "esol")]
    lines = ["# AqSolDB -> ESOL (RMSE, log10 mol/L)", "",
             f"ESOL molecules also present in AqSolDB: {int(esol['key'].isin(set(aq['key'])).sum())} of {len(esol)}. "
             "Test set = all of ESOL. Mean +/- sample sd over seeds; the seed changes the model init and the 90/10 train/val split.", "",
             "| Setting | Model | n train | n test | RMSE | Seeds |", "| --- | --- | --- | --- | --- | --- |"]
    for (variant, model), g in res.groupby(["variant", "model"], sort=False):
        sd = g["rmse"].std(ddof=1) if len(g) > 1 else float("nan")
        lines.append(f"| train AqSolDB ({'overlap removed' if variant == 'external' else 'overlap kept'}) -> ESOL | {model} | "
                     f"{int(g['n_train'].iloc[0])} | {int(g['n_test'].iloc[0])} | {g['rmse'].mean():.3f} +/- {sd:.3f} | {len(g)} |")
    lines += ["", "Within-ESOL reference (results/eval_results.csv, 113-114 test molecules):", "",
              "| Setting | Model | RMSE | Seeds |", "| --- | --- | --- | --- |"]
    for (split, model), g in ref.groupby(["split", "model"], sort=False):
        lines.append(f"| train ESOL, {split} split -> ESOL | {model} | {g['value'].mean():.3f} +/- {g['value'].std(ddof=1):.3f} | {len(g)} |")
    with open(OUT_MD, "w") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
