"""Does the spread of a 5-model ensemble (or distance to the training set) predict real error?

For regression sets only. Three settings, each with 5 Chemprop models that differ only in seed
(or, for AqSolDB -> ESOL, in seed and train/val draw) and share one test set:

- random:   one fixed random 80/10/10 split (split seed 0), 5 model seeds
- scaffold: the fixed scaffold split, 5 model seeds (re-uses runs from run_eval.py)
- aq2esol:  train on AqSolDB minus ESOL, test on all of ESOL (re-uses runs from cross_dataset.py)

    python main/scripts/uncertainty.py --train-missing

Writes results/uncertainty.md and results/uncertainty.csv.
"""
from __future__ import annotations

import argparse
import os
import sys

import numpy as np
import pandas as pd
from rdkit import Chem, DataStructs
from rdkit.Chem import rdFingerprintGenerator
from scipy.stats import spearmanr

sys.path.insert(0, os.path.dirname(__file__))
from datasets import DATASETS, load_clean, make_split  # noqa: E402
from run_eval import RUNS_DIR, run_chemprop  # noqa: E402

SEEDS = [0, 1, 2, 3, 4]
REGRESSION = ["freesolv", "esol", "lipophilicity"]
OUT_MD = os.path.join("results", "uncertainty.md")
OUT_CSV = os.path.join("results", "uncertainty.csv")
_GEN = rdFingerprintGenerator.GetMorganGenerator(radius=2, fpSize=2048)


def pred_path(tag: str) -> str:
    return os.path.join(RUNS_DIR, tag, "out", "model_0", "test_predictions.csv")


def train_missing_random_ensembles():
    for name in REGRESSION:
        ds, df = DATASETS[name], load_clean(name)
        tri, vai, tei = make_split(df, "random", 0)
        tr, va, te = df.iloc[tri], df.iloc[vai], df.iloc[tei]
        for seed in SEEDS:
            tag = f"{name}_randomfixed_{seed}"
            if not os.path.exists(pred_path(tag)):
                run_chemprop(ds, tr, va, te, seed, tag)
                print("trained", tag, flush=True)


def fingerprints(smiles):
    return [_GEN.GetFingerprint(Chem.MolFromSmiles(s)) for s in smiles]


def max_similarity(test_smiles, tags) -> np.ndarray:
    train = set()
    for t in tags:
        for part in ("train", "val"):
            train |= set(pd.read_csv(os.path.join(RUNS_DIR, t, f"{part}.csv"))["smiles"])
    train_fps = fingerprints(sorted(train))
    return np.array([max(DataStructs.BulkTanimotoSimilarity(fp, train_fps)) for fp in fingerprints(test_smiles)])


def rmse(x):
    return float(np.sqrt(np.mean(np.square(x))))


def boot_spearman(a, b, n=1000, seed=0):
    rng = np.random.default_rng(seed)
    idx = np.arange(len(a))
    vals = []
    for _ in range(n):
        s = rng.choice(idx, len(idx))
        vals.append(spearmanr(a[s], b[s])[0])
    return np.percentile(vals, [2.5, 97.5])


def analyse(setting, name, tags):
    target = DATASETS[name].targets[0]
    preds = [pd.read_csv(pred_path(t)) for t in tags]
    smiles = preds[0]["smiles"]
    assert all((p["smiles"].values == smiles.values).all() for p in preds)
    truth = pd.read_csv(os.path.join(RUNS_DIR, tags[0], "test.csv"))[target].to_numpy()
    mat = np.stack([p[target].to_numpy() for p in preds])  # members x molecules
    mean, sd = mat.mean(0), mat.std(0, ddof=1)
    err = mean - truth
    abs_err = np.abs(err)
    sim = max_similarity(list(smiles), tags)
    top = lambda score: score >= np.quantile(score, 0.8)  # noqa: E731  flagged 20%
    flag_sd, flag_sim = top(sd), top(-sim)
    row = dict(
        setting=setting, dataset=name, n_test=len(truth), members=len(tags),
        single_rmse=np.mean([rmse(m - truth) for m in mat]), ensemble_rmse=rmse(err),
        rho_sd=spearmanr(sd, abs_err)[0], rho_sd_lo=boot_spearman(sd, abs_err)[0], rho_sd_hi=boot_spearman(sd, abs_err)[1],
        rho_sim=spearmanr(-sim, abs_err)[0],
        coverage_196sd=float(np.mean(abs_err <= 1.96 * sd)),
        rmse_flag_sd=rmse(err[flag_sd]), rmse_rest_sd=rmse(err[~flag_sd]),
        rmse_flag_sim=rmse(err[flag_sim]), rmse_rest_sim=rmse(err[~flag_sim]),
        median_sd=float(np.median(sd)),
    )
    return row


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--train-missing", action="store_true", help="train the 5-seed fixed-random-split ensembles")
    args = ap.parse_args()
    if args.train_missing:
        train_missing_random_ensembles()

    rows = []
    for name in REGRESSION:
        rows.append(analyse("random (split 0)", name, [f"{name}_randomfixed_{s}" for s in SEEDS]))
        rows.append(analyse("scaffold", name, [f"{name}_scaffold_{s}" for s in SEEDS]))
    rows.append(analyse("AqSolDB -> ESOL", "esol", [f"aq2esol_external_{s}" for s in SEEDS]))
    df = pd.DataFrame(rows)
    df.to_csv(OUT_CSV, index=False)

    units = {n: DATASETS[n].unit for n in REGRESSION}
    lines = [
        "# Does ensemble spread or distance to the training set predict error?", "",
        "Regression sets only. 5 Chemprop models per row (30 epochs, untuned). The table reports the ensemble-mean prediction. "
        "RMSE units: FreeSolv kcal/mol, ESOL log10 mol/L, Lipophilicity logD. "
        "rho = Spearman correlation between the score and the absolute error of the ensemble mean (95% bootstrap CI for the ensemble sd). "
        "'Flagged' = the 20% of test molecules with the highest ensemble sd, or the lowest max-Tanimoto similarity to the training set.", "",
        "| Setting | Dataset | n test | Single-model RMSE | Ensemble RMSE | rho (sd) [95% CI] | rho (1 - similarity) | 1.96 sd coverage | RMSE flagged by sd / rest | RMSE flagged by similarity / rest |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for r in rows:
        lines.append(
            f"| {r['setting']} | {r['dataset']} | {r['n_test']} | {r['single_rmse']:.3f} | {r['ensemble_rmse']:.3f} | "
            f"{r['rho_sd']:.2f} [{r['rho_sd_lo']:.2f}, {r['rho_sd_hi']:.2f}] | {r['rho_sim']:.2f} | {100 * r['coverage_196sd']:.0f}% | "
            f"{r['rmse_flag_sd']:.2f} / {r['rmse_rest_sd']:.2f} | {r['rmse_flag_sim']:.2f} / {r['rmse_rest_sim']:.2f} |")
    with open(OUT_MD, "w") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
