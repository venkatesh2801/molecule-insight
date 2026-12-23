"""Export the numbers the front end shows, so no figure in the UI is typed by hand.

Reads the raw datasets and the result tables under results/ and writes JSON into
frontend/src/data/. Run from the repository root:

    python main/scripts/export_frontend_data.py              # reference, evaluation, audit
    python main/scripts/export_frontend_data.py --examples   # also run the trained models on the
                                                             # example molecules (needs model files)

The atom-explanation numbers (explain.json) come from results/explain_faithfulness.csv, which
main/scripts/explain_eval.py writes.

Per-assay Tox21 AUCs come from results/tox21_per_task_auc.csv. If runs/eval/ from run_eval.py is
present they are recomputed and that file is rewritten.
"""
from __future__ import annotations

import argparse
import glob
import json
import os
import re
import subprocess
import sys

import numpy as np
import pandas as pd
from sklearn.metrics import roc_auc_score

sys.path.insert(0, os.path.dirname(__file__))
from datasets import DATASETS, TOX21_TASKS, load_clean  # noqa: E402

OUT = os.path.join("frontend", "src", "data")
TASK_AUC_CSV = os.path.join("results", "tox21_per_task_auc.csv")

PROPERTIES = {  # API key -> (dataset, label shown in the UI)
    "solubility": "esol",
    "logP": "lipophilicity",
    "hydration_energy": "freesolv",
}

ASSAY_INFO = {
    "NR-AR": ("NR", "Androgen receptor", "Activation of the androgen receptor (male sex hormone pathway)."),
    "NR-AR-LBD": ("NR", "Androgen receptor, binding domain", "Binding to the ligand-binding domain of the androgen receptor."),
    "NR-AhR": ("NR", "Aryl hydrocarbon receptor", "Activation of the receptor that responds to dioxin-like pollutants."),
    "NR-Aromatase": ("NR", "Aromatase", "Inhibition of the enzyme that makes oestrogen."),
    "NR-ER": ("NR", "Oestrogen receptor", "Activation of the oestrogen receptor (female sex hormone pathway)."),
    "NR-ER-LBD": ("NR", "Oestrogen receptor, binding domain", "Binding to the ligand-binding domain of the oestrogen receptor."),
    "NR-PPAR-gamma": ("NR", "PPAR-gamma", "Activation of a receptor that regulates fat storage and glucose metabolism."),
    "SR-ARE": ("SR", "Antioxidant response", "Oxidative-stress response element (ARE) activation."),
    "SR-ATAD5": ("SR", "ATAD5", "A DNA damage marker."),
    "SR-HSE": ("SR", "Heat shock response", "Activation of the heat-shock stress response."),
    "SR-MMP": ("SR", "Mitochondrial membrane", "Loss of mitochondrial membrane potential."),
    "SR-p53": ("SR", "p53 pathway", "Activation of p53, the cell-stress and DNA-damage pathway."),
}

EXAMPLES = [
    ("Ethanol", "CCO"),
    ("Benzene", "c1ccccc1"),
    ("Aspirin", "CC(=O)Oc1ccccc1C(=O)O"),
    ("Caffeine", "Cn1cnc2c1c(=O)n(C)c(=O)n2C"),
    ("Paracetamol", "CC(=O)Nc1ccc(O)cc1"),
    ("Ibuprofen", "CC(C)Cc1ccc(cc1)C(C)C(=O)O"),
    ("Glucose", "OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O"),
    ("Nicotine", "CN1CCC[C@H]1c1cccnc1"),
    ("Bisphenol A", "CC(C)(c1ccc(O)cc1)c1ccc(O)cc1"),
    ("DDT", "ClC(Cl)(Cl)C(c1ccc(Cl)cc1)c1ccc(Cl)cc1"),
    ("Testosterone", "C[C@]12CC[C@H]3[C@@H](CCC4=CC(=O)CC[C@]34C)[C@@H]1CC[C@@H]2O"),
    ("Atrazine", "CCNc1nc(Cl)nc(NC(C)C)n1"),
    ("Dodecane", "CCCCCCCCCCCC"),
]


def write(name, obj):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, name)
    with open(path, "w") as f:
        json.dump(obj, f, separators=(",", ":"))
    print(f"wrote {path} ({os.path.getsize(path) / 1024:.1f} KB)")


def r(x, n=3):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else round(float(x), n)


def eval_stats(ev, dataset, split, model="chemprop"):
    g = ev[(ev["dataset"] == dataset) & (ev["split"] == split) & (ev["model"] == model)]
    return {"mean": r(g["value"].mean()), "sd": r(g["value"].std(ddof=1)), "seeds": int(len(g)), "n_test": int(g["n_test"].iloc[0])}


def task_auc():
    runs = sorted(glob.glob("runs/eval/tox21_random_*/out/model_0/test_predictions.csv"))
    if runs:
        rows = []
        for f in runs:
            d = os.path.dirname(os.path.dirname(os.path.dirname(f)))
            truth = pd.read_csv(os.path.join(d, "test.csv"))
            pred = pd.read_csv(f)
            for t in TOX21_TASKS:
                m = truth[t].notna()
                rows.append({"seed": int(d.split("_")[-1]), "task": t, "auc": roc_auc_score(truth[t][m], pred[t][m])})
        pd.DataFrame(rows).to_csv(TASK_AUC_CSV, index=False)
    return pd.read_csv(TASK_AUC_CSV).groupby("task")["auc"].agg(["mean", "std", "count"])


def reference(ev):
    props = {}
    for key, name in PROPERTIES.items():
        ds = DATASETS[name]
        y = load_clean(name)[ds.targets[0]].to_numpy(dtype=float)
        lo, hi = np.floor(y.min()), np.ceil(y.max())
        counts, edges = np.histogram(y, bins=40, range=(lo, hi))
        props[key] = {
            "dataset": {"esol": "ESOL", "lipophilicity": "Lipophilicity", "freesolv": "FreeSolv"}[name],
            "unit": ds.unit, "n": int(len(y)), "min": r(y.min()), "max": r(y.max()),
            "mean": r(y.mean()), "sd": r(y.std(ddof=1)),
            "bins": {"edges": [r(e) for e in edges], "counts": counts.tolist()},
            "quantiles": [r(q) for q in np.percentile(y, np.arange(0, 101))],
            "rmse": {"random": eval_stats(ev, name, "random"), "scaffold": eval_stats(ev, name, "scaffold")},
        }
    tox = load_clean("tox21")
    auc = task_auc()
    assays = []
    for t in TOX21_TASKS:
        measured = tox[t].dropna()
        group, label, blurb = ASSAY_INFO[t]
        assays.append({
            "id": t, "group": group, "label": label, "blurb": blurb,
            "n_measured": int(len(measured)), "missing": r(1 - len(measured) / len(tox), 4),
            "base_rate": r(measured.mean(), 4),
            "auc_mean": r(auc.loc[t, "mean"]), "auc_sd": r(auc.loc[t, "std"]), "auc_runs": int(auc.loc[t, "count"]),
        })
    mean_auc = eval_stats(ev, "tox21", "random")
    mean_auc_scaffold = eval_stats(ev, "tox21", "scaffold")
    return {"properties": props, "toxicity": {"assays": assays, "auc": {"random": mean_auc, "scaffold": mean_auc_scaffold}}}


def similarity_bins():
    text = open(os.path.join("results", "cross_dataset_similarity.md")).read()
    rows = re.findall(r"^\| (<0\.4|0\.4-0\.6|0\.6-0\.8|>=0\.8|all) \| (\d+) \| ([\d.]+) \|$", text, re.M)
    return [{"bin": b, "n": int(n), "rmse": float(v)} for b, n, v in rows]


def evaluation():
    ev = pd.read_csv(os.path.join("results", "eval_results.csv"))
    cross = pd.read_csv(os.path.join("results", "cross_dataset.csv"))
    unc = pd.read_csv(os.path.join("results", "uncertainty.csv"))
    return ev, {
        "runs": [{k: (r(v, 6) if k == "value" else v) for k, v in row.items()} for row in ev.to_dict("records")],
        "cross": [{k: (r(v, 6) if k == "rmse" else v) for k, v in row.items()} for row in cross.to_dict("records")],
        "similarity": similarity_bins(),
        "uncertainty": [{k: (r(v, 3) if isinstance(v, float) else v) for k, v in row.items()} for row in unc.to_dict("records")],
    }


def audit():
    out = {}
    # FreeSolv before/after: the z-scored values the original pipeline wrote vs the real ones.
    try:
        old = subprocess.run(["git", "show", "75171a1:main/data/raw/freesolv.csv"], capture_output=True, text=True, check=True).stdout
        z = pd.read_csv(pd.io.common.StringIO(old))["y"].to_numpy(dtype=float)
    except Exception as exc:  # noqa: BLE001
        print("could not read original FreeSolv from git history:", exc)
        z = None
    real = load_clean("freesolv")["hydration_energy"].to_numpy(dtype=float)
    if z is not None:
        # The z-scores are an exact affine transform of the real values; fit it on sorted values.
        a, b = np.polyfit(np.sort(z), np.sort(real), 1)
        r2 = float(np.corrcoef(np.sort(z), np.sort(real))[0, 1] ** 2)
        out["freesolv"] = {
            "z": [r(v) for v in np.sort(z)], "real": [r(v) for v in np.sort(real)],
            "scale": r(a, 4), "shift": r(b, 4), "r2": r(r2, 6),
            "z_stats": {"min": r(z.min()), "max": r(z.max()), "mean": r(z.mean()), "sd": r(z.std(ddof=1))},
            "real_stats": {"min": r(real.min()), "max": r(real.max()), "mean": r(real.mean()), "sd": r(real.std(ddof=1))},
        }
    # Tox21: a seeded slice, 12 assays x 240 compounds. 0 = inactive, 1 = active, 2 = not tested.
    tox = pd.read_csv(os.path.join("main", "data", "raw", "tox21.csv"))
    sl = tox.sample(240, random_state=7).reset_index(drop=True)
    grid = {t: [2 if np.isnan(v) else int(v) for v in sl[t]] for t in TOX21_TASKS}
    out["tox21"] = {"grid": grid, "missing": {t: r(tox[t].isna().mean(), 4) for t in TOX21_TASKS}, "n_total": int(len(tox))}
    # AqSolDB / ESOL overlap
    from cross_dataset import connectivity_key, load_aqsoldb  # noqa: E402

    aq, esol = load_aqsoldb(), load_clean("esol")
    aq_keys = set(aq["smiles"].map(connectivity_key))
    es_keys = set(esol["smiles"].map(connectivity_key))
    out["overlap"] = {"esol": int(len(esol)), "aqsoldb": int(len(aq)),
                      "esol_in_aqsoldb": int(sum(k in aq_keys for k in esol["smiles"].map(connectivity_key))),
                      "aqsoldb_rows_matching_esol": int(sum(k in es_keys for k in aq["smiles"].map(connectivity_key)))}
    return out


def examples():
    from predict_esol_logp import explain, predict  # noqa: E402

    preds = predict([s for _, s in EXAMPLES])
    return {"generated": pd.Timestamp.now().strftime("%Y-%m-%d"),
            "note": "Saved output of the trained models (seed-0 random split), used only when the API is offline.",
            "molecules": [{"name": n, "smiles": s, "prediction": preds.get(s), "explanation": explain(s)} for n, s in EXAMPLES]}


EXPLAIN_CSV = os.path.join("results", "explain_faithfulness.csv")
EXPLAIN_DATASET = {"solubility": "esol", "logP": "lipophilicity", "hydration_energy": "freesolv", "toxicity": "tox21"}


def explain_checks():
    """Faithfulness numbers of the atom explanations (results/explain_faithfulness.csv) for the Audit page,
    and the share that draws a full-size halo on the Predict page."""
    if not os.path.exists(EXPLAIN_CSV):
        print(f"{EXPLAIN_CSV} not found: run main/scripts/explain_eval.py first; explain.json not written")
        return None
    frame = pd.read_csv(EXPLAIN_CSV)

    def stat(dataset, check):
        sel = frame[(frame["dataset"] == dataset) & (frame["check"] == check)]
        if sel.empty:
            return None
        n_out = len(sel)
        return {
            "outputs": int(n_out),
            "n_molecules": int(sel["n_molecules"].min()),
            "mean": r(sel["value"].mean(), 6),
            "low": r(sel["value"].min(), 6),
            "high": r(sel["value"].max(), 6),
            "ci_low": r(sel["ci_low"].mean(), 6),
            "ci_high": r(sel["ci_high"].mean(), 6),
            "unit": str(sel["unit"].iloc[0]),
        }

    checks = {}
    for name, dataset in EXPLAIN_DATASET.items():
        entry = {"dataset": dataset}
        for check in ("rho_removal", "rho_removal_shuffled", "rho_reinit_abs", "top_atom_beats_typical", "bottom_atom_beats_typical",
                      "top_atom_delta", "bottom_atom_delta", "typical_atom_delta", "polar_minus_carbon", "polar_expected_sign",
                      "polar_expected_sign_reinit", "rho_other_seeds"):
            got = stat(dataset, check)
            if got:
                entry[check] = got
        sums = frame[(frame["dataset"] == dataset) & (frame["check"] == "sum_error_max")]
        entry["sum_error"] = {"max": r(sums["value"].max(), 6), "median": r(sums["ci_low"].median(), 6), "p95": r(sums["ci_high"].max(), 6), "unit": str(sums["unit"].iloc[0])}
        checks[name] = entry

    scale = {}
    for name, dataset in EXPLAIN_DATASET.items():
        sel = frame[(frame["dataset"] == dataset) & (frame["check"] == "share_p90")]
        scale[name] = r(sel["value"].median(), 3)
    return {"generated": pd.Timestamp.now().strftime("%Y-%m-%d"), "method": "integrated gradients on the model inputs", "scale": scale, "checks": checks}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--examples", action="store_true")
    args = ap.parse_args()
    ev, evaluation_json = evaluation()
    write("evaluation.json", evaluation_json)
    write("reference.json", reference(ev))
    write("audit.json", audit())
    checks = explain_checks()
    if checks:
        write("explain.json", checks)
    if args.examples:
        write("examples.json", examples())


if __name__ == "__main__":
    main()
