"""Do the atom explanations say something true about the models?

    python main/scripts/explain_eval.py                    # a few minutes on 4 CPU cores
    python main/scripts/explain_eval.py --extra-seeds 2    # also trains 2 more models per dataset: real compute time

The explanations come from explain.py (integrated gradients on the model's inputs). There is no ground truth for
"which atoms matter to a neural network", so this script runs checks that can fail:

1. Sum check. The atom shares plus the all-zero-graph output must equal the model's output.
2. Atom-removal check. For every atom we delete it from the graph and see how much the prediction moves. The
   explanation should rank atoms in the same order (Spearman correlation inside each molecule), and the atom it
   names as most important should move the prediction more than a typical atom does.
3. Controls. The same correlation with the shares shuffled inside each molecule, and with the shares from a
   network whose weights were re-initialised (Adebayo et al., 2018). Both should be near zero.
4. Chemistry check. Polar atoms (N, O) should lower logD and the hydration energy and raise solubility, compared
   with carbon atoms. This tests the model as much as the explanation.
5. Retrain check (only with --extra-seeds). Models trained again with other seeds on the same split should
   explain the same molecules in the same way.

Everything runs on the held-out test molecules of the seed-0 random 80/10/10 split, the molecules the served
models never saw. Intervals are 95% bootstrap intervals over molecules, so they say nothing about training
variance: one trained model per dataset is checked (plus the extra seeds in check 5).

Writes results/explain_faithfulness.csv and results/explain_faithfulness.md.
"""
from __future__ import annotations

import argparse
import copy
import os
import shutil
import sys
import time

import numpy as np
import pandas as pd
import torch
from chemprop.data.collate import BatchMolGraph
from rdkit import Chem
from scipy.stats import rankdata

sys.path.insert(0, os.path.dirname(__file__))
from datasets import DATASETS, load_clean, make_split  # noqa: E402
from explain import AtomExplainer, raw_output, subgraph  # noqa: E402
from model_bank import LoadedModel  # noqa: E402
from predict_esol_logp import MODEL_PATHS  # noqa: E402

SPLIT, SEED = "random", 0
API_DATASET = {"solubility": "esol", "logP": "lipophilicity", "hydration_energy": "freesolv", "toxicity": "tox21"}
UNIT = {"esol": "log(mol/L)", "lipophilicity": "logD", "freesolv": "kcal/mol", "tox21": "log-odds"}
# Textbook direction of "polar atoms (N, O) minus carbon atoms" for each regression output.
POLAR_EXPECTED_SIGN = {"esol": +1, "lipophilicity": -1, "freesolv": -1}
OUT_CSV = os.path.join("results", "explain_faithfulness.csv")
OUT_MD = os.path.join("results", "explain_faithfulness.md")
EXTRA_DIR = os.path.join("runs", "explain")
BOOTSTRAPS = 2000


def spearman(a: np.ndarray, b: np.ndarray) -> float:
    """Spearman correlation, NaN when either side is constant (for example a symmetric molecule)."""
    if len(a) < 3 or np.ptp(a) < 1e-9 or np.ptp(b) < 1e-9:
        return float("nan")
    ra, rb = rankdata(a), rankdata(b)
    return float(np.corrcoef(ra, rb)[0, 1])


def bootstrap_mean(values: np.ndarray, rng: np.random.Generator):
    """Mean and 95% bootstrap interval over molecules, ignoring NaN."""
    values = values[~np.isnan(values)]
    if len(values) == 0:
        return float("nan"), float("nan"), float("nan"), 0
    means = values[rng.integers(0, len(values), size=(BOOTSTRAPS, len(values)))].mean(1)
    return float(values.mean()), float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5)), len(values)


@torch.inference_mode()
def leave_one_out(loaded: LoadedModel, mol: Chem.Mol) -> np.ndarray:
    """Prediction minus the prediction with atom v deleted, for every atom v. Shape (n_atoms, n_outputs)."""
    mg = loaded.featurizer(mol)
    n = mg.V.shape[0]
    graphs = [mg] + [subgraph(mg, np.arange(n) != v) for v in range(n)]
    out = raw_output(loaded.model, BatchMolGraph(graphs)).numpy()
    return out[0] - out[1:]


def reinitialised(loaded: LoadedModel, seed: int = 0) -> LoadedModel:
    """A copy whose learned layers are replaced by fresh random ones (the output scaling is kept)."""
    clone = copy.deepcopy(loaded)
    torch.manual_seed(seed)
    for module in clone.model.modules():
        if isinstance(module, torch.nn.Linear):
            module.reset_parameters()
    clone.model.eval()
    return clone


def test_molecules(dataset: str, limit: int | None):
    df = load_clean(dataset)
    _, _, test_index = make_split(df, SPLIT, SEED)
    smiles = df.iloc[test_index]["smiles"].tolist()
    mols = [Chem.MolFromSmiles(s) for s in smiles]
    keep = [(s, m) for s, m in zip(smiles, mols) if m is not None and m.GetNumAtoms() >= 3]
    if limit:
        keep = keep[:limit]
    return len(smiles), keep


def train_extra(dataset: str, seeds):
    """Train the same model again with other seeds on the same split. Returns {seed: checkpoint path}."""
    from run_eval import RUNS_DIR, run_chemprop  # imported here: needs scikit-learn and starts no work on import

    ds = DATASETS[dataset]
    df = load_clean(dataset)
    tri, vai, tei = make_split(df, SPLIT, SEED)
    tr, va, te = df.iloc[tri], df.iloc[vai], df.iloc[tei]
    os.makedirs(EXTRA_DIR, exist_ok=True)
    paths = {}
    for seed in seeds:
        dest = os.path.join(EXTRA_DIR, f"{dataset}_seed{seed}.pt")
        if not os.path.exists(dest):
            t0 = time.time()
            tag = f"explain_{dataset}_s{seed}"
            run_chemprop(ds, tr, va, te, seed, tag)
            shutil.copy(os.path.join(RUNS_DIR, tag, "out", "model_0", "best.pt"), dest)
            print(f"  trained {dataset} seed {seed} in {time.time() - t0:.0f} s", flush=True)
        paths[seed] = dest
    return paths


def evaluate(api_name: str, dataset: str, limit, extra_paths: dict, rng) -> tuple[list[dict], dict]:
    loaded = LoadedModel(MODEL_PATHS[api_name])
    explainer = AtomExplainer(loaded)
    scrambled = AtomExplainer(reinitialised(loaded))
    others = {seed: AtomExplainer(LoadedModel(path)) for seed, path in extra_paths.items()}

    n_test, molecules = test_molecules(dataset, limit)
    columns = loaded.columns
    k = len(columns)
    per = {name: {key: [] for key in ("rho", "rho_shuffled", "rho_reinit", "rho_reinit_abs", "rho_seed", "top", "bottom", "mean", "top_wins", "bottom_wins", "polar", "polar_reinit", "error", "value", "abs_share")}
           for name in columns}
    unit = UNIT[dataset]
    t0 = time.time()
    for i, (smi, mol) in enumerate(molecules):
        explanation = explainer.explain_mol(mol, smi)
        effect = leave_one_out(loaded, mol)  # (atoms, outputs), prediction minus prediction without the atom
        reinit = scrambled.explain_mol(mol, smi)
        seeds = [other.explain_mol(mol, smi) for other in others.values()]
        symbols = np.array(explanation.atoms)
        polar = np.isin(symbols, ["N", "O"])
        carbon = symbols == "C"
        for j, name in enumerate(columns):
            share = np.array(explanation.tasks[name].contributions)
            bucket = per[name]
            bucket["error"].append(explanation.tasks[name].error)
            bucket["value"].append(explanation.tasks[name].value)
            bucket["abs_share"].extend(np.abs(share).tolist())
            bucket["rho"].append(spearman(share, effect[:, j]))
            # 20 shuffles per molecule, so the control is a stable mean and not one lucky or unlucky draw.
            bucket["rho_shuffled"].append(float(np.nanmean([spearman(rng.permutation(share), effect[:, j]) for _ in range(20)])) if np.ptp(share) >= 1e-9 else float("nan"))
            untrained = np.array(reinit.tasks[name].contributions)
            bucket["rho_reinit"].append(spearman(share, untrained))
            # The sign of an untrained network's output is arbitrary, so the control that matters compares sizes.
            bucket["rho_reinit_abs"].append(spearman(np.abs(share), np.abs(untrained)))
            if seeds:
                bucket["rho_seed"].append(float(np.nanmean([spearman(share, np.array(s.tasks[name].contributions)) for s in seeds])))
            # Deleting an atom changes the prediction by -effect. A good explanation names atoms whose deletion
            # lowers the prediction (positive share) or raises it (negative share) more than a typical atom does.
            delta = -effect[:, j]
            if np.ptp(share) >= 1e-9:
                top, bottom = int(np.argmax(share)), int(np.argmin(share))
                bucket["top"].append(delta[top])
                bucket["bottom"].append(delta[bottom])
                bucket["mean"].append(delta.mean())
                bucket["top_wins"].append(float(delta[top] < delta.mean()))
                bucket["bottom_wins"].append(float(delta[bottom] > delta.mean()))
            if dataset in POLAR_EXPECTED_SIGN and polar.any() and carbon.any():
                bucket["polar"].append(share[polar].mean() - share[carbon].mean())
                other_share = np.array(reinit.tasks[name].contributions)
                bucket["polar_reinit"].append(other_share[polar].mean() - other_share[carbon].mean())
        if (i + 1) % 100 == 0:
            print(f"    {api_name}: {i + 1}/{len(molecules)} molecules, {time.time() - t0:.0f} s", flush=True)

    rows = []

    def add(output, check, values, units="", note=""):
        mean, lo, hi, n = bootstrap_mean(np.asarray(values, dtype=float), rng)
        rows.append(dict(dataset=dataset, output=output, check=check, n_molecules=n, value=mean, ci_low=lo, ci_high=hi, unit=units, note=note))

    for name in columns:
        b = per[name]
        err = np.array(b["error"])
        rows.append(dict(dataset=dataset, output=name, check="sum_error_max", n_molecules=len(err), value=float(err.max()), ci_low=float(np.median(err)), ci_high=float(np.percentile(err, 95)),
                         unit=unit, note="value = max, ci_low = median, ci_high = 95th percentile of |baseline + shares - prediction|"))
        rows.append(dict(dataset=dataset, output=name, check="share_p90", n_molecules=len(err), value=float(np.percentile(b["abs_share"], 90)), ci_low=float("nan"), ci_high=float("nan"), unit=unit,
                         note="90th percentile of the absolute atom shares: the share that draws a full-size halo on the Predict page"))
        add(name, "rho_removal", b["rho"], "Spearman")
        add(name, "rho_removal_shuffled", b["rho_shuffled"], "Spearman", "shares shuffled inside each molecule")
        add(name, "rho_removal_reinit", b["rho_reinit"], "Spearman", "signed shares against the shares of a network with re-initialised weights; the sign of an untrained output is arbitrary")
        add(name, "rho_reinit_abs", b["rho_reinit_abs"], "Spearman", "absolute shares against the absolute shares of a network with re-initialised weights")
        add(name, "top_atom_delta", b["top"], unit, "change in prediction when the highest-share atom is deleted")
        add(name, "bottom_atom_delta", b["bottom"], unit, "change in prediction when the lowest-share atom is deleted")
        add(name, "typical_atom_delta", b["mean"], unit, "change in prediction when an average atom is deleted")
        add(name, "top_atom_beats_typical", b["top_wins"], "fraction", "highest-share atom lowers the prediction more than the average atom")
        add(name, "bottom_atom_beats_typical", b["bottom_wins"], "fraction", "lowest-share atom raises the prediction more than the average atom")
        if b["polar"]:
            add(name, "polar_minus_carbon", b["polar"], unit, "mean share of N and O atoms minus mean share of C atoms")
            sign = POLAR_EXPECTED_SIGN[dataset]
            add(name, "polar_expected_sign", [float(np.sign(v) == sign) for v in b["polar"]], "fraction", f"molecules where polar minus carbon has the expected sign ({'+' if sign > 0 else '-'})")
            add(name, "polar_expected_sign_reinit", [float(np.sign(v) == sign) for v in b["polar_reinit"]], "fraction", "same, for the network with re-initialised weights")
        if b["rho_seed"]:
            add(name, "rho_other_seeds", b["rho_seed"], "Spearman", f"shares of this model vs shares of models trained again with seeds {sorted(extra_paths)}")
    meta = dict(n_test=n_test, n_used=len(molecules), seconds=time.time() - t0)
    return rows, meta


def write_report(rows: list[dict], metas: dict, extra_seeds: list[int]):
    frame = pd.DataFrame(rows)
    os.makedirs("results", exist_ok=True)
    frame.to_csv(OUT_CSV, index=False, float_format="%.5g")

    def get(dataset, output, check):
        sel = frame[(frame.dataset == dataset) & (frame.output == output) & (frame.check == check)]
        return sel.iloc[0] if len(sel) else None

    def fmt(r, digits=2):
        if r is None:
            return "n/a"
        return f"{r.value:.{digits}f} [{r.ci_low:.{digits}f}, {r.ci_high:.{digits}f}]"

    lines = [
        "# Atom explanations: do they say something true about the model?",
        "",
        "Method: integrated gradients on the model inputs, credit for a bond split between its two atoms (`main/scripts/explain.py`).",
        f"Models: the four models the API serves, each trained once on the seed-{SEED} {SPLIT} 80/10/10 split. "
        "Molecules: only the held-out test molecules of that split (the molecules the models never saw), with at least 3 atoms. "
        "Intervals are 95% bootstrap intervals over molecules; they do not include training variance, because one trained model is checked per dataset"
        + (f" (the retrain row uses seeds {extra_seeds} as well)." if extra_seeds else "."),
        "",
        "| dataset | test molecules (checked / total) | unit of the output |",
        "|---|---|---|",
    ]
    for dataset, m in metas.items():
        lines.append(f"| {dataset} | {m['n_used']} / {m['n_test']} | {UNIT[dataset]} |")

    lines += ["", "## 1. Sum check", "",
              "The largest gap between (output for the all-zero graph + all atom shares) and the model's output, over all checked molecules, in the output's own unit.", "",
              "| dataset | output | largest gap | median gap | 95th percentile gap | unit |", "|---|---|---|---|---|---|"]
    for dataset in metas:
        for output in frame[(frame.dataset == dataset)].output.unique():
            r = get(dataset, output, "sum_error_max")
            lines.append(f"| {dataset} | {output} | {r.value:.4f} | {r.ci_low:.5f} | {r.ci_high:.4f} | {r.unit} |")

    lines += ["", "## 2. Does the explanation rank atoms like deleting them does?", "",
              "Spearman correlation inside each molecule between the share of an atom and how much the prediction changes when that atom is deleted from the graph, averaged over molecules. "
              "The shuffled column shuffles the shares inside each molecule. The last column compares the size of each atom's share (ignoring sign, because the sign of an untrained network's output is arbitrary) "
              "with the sizes from the same architecture with random weights; a low value means the pattern depends on what the model learned and not on the graph alone. "
              "Molecules where either side is constant (for example benzene) are left out of the mean.", "",
              "| dataset | output | molecules | shares vs deletion | shuffled shares vs deletion | sizes of shares vs sizes from an untrained network |", "|---|---|---|---|---|---|"]
    for dataset in metas:
        for output in frame[(frame.dataset == dataset)].output.unique():
            r = get(dataset, output, "rho_removal")
            lines.append(f"| {dataset} | {output} | {int(r.n_molecules)} | {fmt(r)} | {fmt(get(dataset, output, 'rho_removal_shuffled'))} | {fmt(get(dataset, output, 'rho_reinit_abs'))} |")

    lines += ["", "## 3. Is the atom the explanation names more important than a typical atom?", "",
              "For each molecule, the atom with the highest share and the atom with the lowest share are deleted. Columns give the mean change in the prediction (output unit), "
              "and how often deleting the highest-share atom lowers the prediction more than deleting an average atom does, and the lowest-share atom raises it more. "
              "Chance is 50%.", "",
              "| dataset | output | delete highest-share atom | delete lowest-share atom | delete a typical atom | highest beats typical | lowest beats typical | unit |", "|---|---|---|---|---|---|---|---|"]
    for dataset in metas:
        for output in frame[(frame.dataset == dataset)].output.unique():
            t, bt, ty = get(dataset, output, "top_atom_delta"), get(dataset, output, "bottom_atom_delta"), get(dataset, output, "typical_atom_delta")
            w, bw = get(dataset, output, "top_atom_beats_typical"), get(dataset, output, "bottom_atom_beats_typical")
            lines.append(f"| {dataset} | {output} | {t.value:+.2f} | {bt.value:+.2f} | {ty.value:+.2f} | {100 * w.value:.0f}% | {100 * bw.value:.0f}% | {t.unit} |")

    lines += ["", "## 4. Polar atoms against carbon", "",
              "Mean share of N and O atoms minus mean share of C atoms, for molecules that have both. Expected sign: solubility positive, logD negative, hydration energy negative. "
              "The last column is the same check on the network with re-initialised weights.", "",
              "| dataset | output | molecules | polar minus carbon | expected sign holds | same for re-initialised network |", "|---|---|---|---|---|---|"]
    for dataset in metas:
        for output in frame[(frame.dataset == dataset)].output.unique():
            r = get(dataset, output, "polar_minus_carbon")
            if r is None:
                continue
            h, hr = get(dataset, output, "polar_expected_sign"), get(dataset, output, "polar_expected_sign_reinit")
            lines.append(f"| {dataset} | {output} | {int(r.n_molecules)} | {r.value:+.2f} {r.unit} | {100 * h.value:.0f}% | {100 * hr.value:.0f}% |")

    if extra_seeds:
        lines += ["", f"## 5. Retrained models (seeds {extra_seeds}, same split)", "",
                  "Spearman correlation inside each molecule between the shares of the served model (seed 0) and the shares of a model trained again with another seed, averaged over molecules and seeds.", "",
                  "| dataset | output | molecules | agreement |", "|---|---|---|---|"]
        for dataset in metas:
            for output in frame[(frame.dataset == dataset)].output.unique():
                r = get(dataset, output, "rho_other_seeds")
                if r is not None:
                    lines.append(f"| {dataset} | {output} | {int(r.n_molecules)} | {fmt(r)} |")

    lines += ["", "## What these checks do not show", "",
              "- Deleting an atom produces a graph that is not a real molecule, and the neighbours keep the hydrogen counts they had. The removal check measures the model's sensitivity, not chemistry.",
              "- A share says how much the model's output depends on an atom and the bonds around it. It is not a measurement of what the atom does in the real molecule.",
              "- Tox21 has no polar-versus-carbon expectation, so its explanations are held to checks 1 to 3 only."]
    with open(OUT_MD, "w") as handle:
        handle.write("\n".join(lines) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--limit", type=int, default=None, help="check only the first N test molecules of each dataset (quick run, does not write results)")
    parser.add_argument("--extra-seeds", type=int, default=0, help="also train this many extra models per dataset and compare their explanations")
    parser.add_argument("--train-only", action="store_true", help="only train the extra models, then stop")
    parser.add_argument("--datasets", nargs="+", default=list(API_DATASET.values()))
    args = parser.parse_args()

    seeds = list(range(1, args.extra_seeds + 1))
    extra = {}
    for dataset in args.datasets:
        extra[dataset] = train_extra(dataset, seeds) if seeds else {}
    if args.train_only:
        return

    rng = np.random.default_rng(0)
    rows, metas = [], {}
    for api_name, dataset in API_DATASET.items():
        if dataset not in args.datasets:
            continue
        print(f"{dataset}: checking explanations of {api_name}", flush=True)
        r, meta = evaluate(api_name, dataset, args.limit, extra[dataset], rng)
        rows += r
        metas[dataset] = meta
        print(f"  done in {meta['seconds']:.0f} s ({meta['n_used']} of {meta['n_test']} test molecules)", flush=True)
    if args.limit:
        print(pd.DataFrame(rows)[["dataset", "output", "check", "n_molecules", "value", "ci_low", "ci_high"]].to_string())
        return
    write_report(rows, metas, seeds)
    print(f"wrote {OUT_CSV} and {OUT_MD}")


if __name__ == "__main__":
    main()
