"""Evaluate Chemprop and a Morgan-fingerprint random forest on identical splits.

Usage (from the repository root):

    python main/scripts/run_eval.py --datasets freesolv esol --splits random scaffold --seeds 0 1 2 3 4

Writes one row per (dataset, split, seed, model) to results/eval_results.csv
and a mean +/- sd summary to results/eval_summary.md. Existing rows are kept,
so an interrupted run can be resumed with the same command.
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time

import numpy as np
import pandas as pd
from rdkit import Chem
from rdkit.Chem import rdFingerprintGenerator
from sklearn.ensemble import RandomForestClassifier, RandomForestRegressor
from sklearn.metrics import roc_auc_score

sys.path.insert(0, os.path.dirname(__file__))
from datasets import DATASETS, load_clean, make_split  # noqa: E402

RUNS_DIR = os.path.join("runs", "eval")
RESULTS_CSV = os.path.join("results", "eval_results.csv")
SUMMARY_MD = os.path.join("results", "eval_summary.md")
EPOCHS = 30
# `python -m chemprop.cli.main` silently does nothing in Chemprop 2.3.1 (the module has no
# __main__ guard), so call the entry point function directly.
CHEMPROP_CMD = [sys.executable, "-c", "from chemprop.cli.main import main; main()"]


def fingerprints(smiles, radius=2, n_bits=2048) -> np.ndarray:
    gen = rdFingerprintGenerator.GetMorganGenerator(radius=radius, fpSize=n_bits)
    return np.array([gen.GetFingerprintAsNumPy(Chem.MolFromSmiles(s)) for s in smiles], dtype=np.uint8)


def score(ds, y_true: pd.DataFrame, y_pred: np.ndarray) -> float:
    """RMSE for regression; mean AUC over tasks, measured labels only, for Tox21."""
    y = y_true.to_numpy(dtype=float)
    if ds.task == "regression":
        return float(np.sqrt(np.mean((y[:, 0] - y_pred[:, 0]) ** 2)))
    aucs = []
    for k in range(y.shape[1]):
        m = ~np.isnan(y[:, k])
        aucs.append(roc_auc_score(y[m, k], y_pred[m, k]))
    return float(np.mean(aucs))


def run_chemprop(ds, tr, va, te, seed, tag) -> np.ndarray:
    d = os.path.join(RUNS_DIR, tag)
    os.makedirs(d, exist_ok=True)
    paths = []
    for part, frame in (("train", tr), ("val", va), ("test", te)):
        p = os.path.join(d, f"{part}.csv")
        frame.to_csv(p, index=False)
        paths.append(p)
    cmd = [
        *CHEMPROP_CMD, "train",
        "--data-path", *paths,
        "--task-type", ds.task,
        "--smiles-columns", "smiles",
        "--target-columns", *ds.targets,
        "--epochs", str(EPOCHS),
        "--metrics", "rmse" if ds.task == "regression" else "roc",
        "--pytorch-seed", str(seed),
        "--save-dir", os.path.join(d, "out"),
        "--num-workers", "0", "--accelerator", "cpu",
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    pred = pd.read_csv(os.path.join(d, "out", "model_0", "test_predictions.csv"))
    assert (pred["smiles"].values == te["smiles"].values).all(), "prediction rows are misaligned"
    return pred[ds.targets].to_numpy(dtype=float)


def run_rf(ds, tr, te, seed) -> np.ndarray:
    xtr, xte = fingerprints(tr["smiles"]), fingerprints(te["smiles"])
    if ds.task == "regression":
        rf = RandomForestRegressor(n_estimators=500, n_jobs=-1, random_state=seed)
        rf.fit(xtr, tr[ds.targets[0]].to_numpy())
        return rf.predict(xte).reshape(-1, 1)
    out = np.zeros((len(te), len(ds.targets)))
    for k, t in enumerate(ds.targets):
        m = tr[t].notna().to_numpy()
        rf = RandomForestClassifier(n_estimators=500, n_jobs=-1, random_state=seed)
        rf.fit(xtr[m], tr[t][m].astype(int).to_numpy())
        out[:, k] = rf.predict_proba(xte)[:, list(rf.classes_).index(1)]
    return out


def baseline_mean(ds, tr, te) -> np.ndarray:
    return np.full((len(te), 1), tr[ds.targets[0]].mean())


def summarize(df: pd.DataFrame) -> str:
    lines = [
        "# Evaluation summary",
        "",
        f"Chemprop {EPOCHS} epochs, default architecture, CPU. RF = 500 trees on Morgan r=2, 2048 bits. "
        "Mean +/- sample sd over seeds. Random split: the seed changes both the split and the model. "
        "Scaffold split: one fixed split, the seed changes the model only.",
        "",
        "| Dataset | Metric (unit) | Split | Test n | Model | Result | Seeds |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for (name, split, model), g in df.groupby(["dataset", "split", "model"], sort=False):
        ds = DATASETS[name]
        sd = g["value"].std(ddof=1) if len(g) > 1 else float("nan")
        n_test = int(g["n_test"].iloc[0]) if g["n_test"].nunique() == 1 else f"{int(g['n_test'].min())}-{int(g['n_test'].max())}"
        lines.append(
            f"| {name} | {ds.metric.upper()} ({ds.unit}) | {split} | {n_test} | {model} | "
            f"{g['value'].mean():.3f} +/- {sd:.3f} | {len(g)} |"
        )
    return "\n".join(lines) + "\n"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--datasets", nargs="+", default=list(DATASETS))
    ap.add_argument("--splits", nargs="+", default=["random", "scaffold"])
    ap.add_argument("--seeds", nargs="+", type=int, default=[0, 1, 2, 3, 4])
    ap.add_argument("--no-chemprop", action="store_true", help="only run the cheap baselines")
    args = ap.parse_args()

    os.makedirs("results", exist_ok=True)
    done = pd.read_csv(RESULTS_CSV) if os.path.exists(RESULTS_CSV) else pd.DataFrame(
        columns=["dataset", "split", "seed", "model", "metric", "value", "n_test"])
    have = set(zip(done["dataset"], done["split"], done["seed"], done["model"]))
    rows = done.to_dict("records")

    for name in args.datasets:
        ds = DATASETS[name]
        df = load_clean(name)
        for split in args.splits:
            for seed in args.seeds:
                tri, vai, tei = make_split(df, split, seed)
                tr, va, te = df.iloc[tri], df.iloc[vai], df.iloc[tei]
                jobs = [("rf_morgan", lambda: run_rf(ds, tr, te, seed))]
                if ds.task == "regression":
                    jobs.insert(0, ("train_mean", lambda: baseline_mean(ds, tr, te)))
                if not args.no_chemprop:
                    jobs.append(("chemprop", lambda: run_chemprop(ds, tr, va, te, seed, f"{name}_{split}_{seed}")))
                for model, fn in jobs:
                    if (name, split, seed, model) in have:
                        continue
                    t0 = time.time()
                    value = score(ds, te[ds.targets], fn())
                    rows.append(dict(dataset=name, split=split, seed=seed, model=model,
                                     metric=ds.metric, value=value, n_test=len(te)))
                    pd.DataFrame(rows).to_csv(RESULTS_CSV, index=False)  # save after every run
                    print(f"{name:14s} {split:8s} seed={seed} {model:10s} {ds.metric}={value:.4f} "
                          f"n_test={len(te)} ({time.time() - t0:.0f}s)", flush=True)

    res = pd.DataFrame(rows)
    with open(SUMMARY_MD, "w") as f:
        f.write(summarize(res))
    print(summarize(res))


if __name__ == "__main__":
    main()
