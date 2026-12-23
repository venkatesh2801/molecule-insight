"""Train the four models the API serves and place them where predict_esol_logp.py looks.

    python main/scripts/train_api_models.py

Each model is trained on the seed-0 random 80/10/10 split (same code path as
run_eval.py) and saved to main/models/<name>_model/fold_0/model_0/model_v2.pt,
with a metadata.json next to it recording split, seed, test score and units.
Model files are git-ignored (*.pt); regenerate them with this script.
"""
from __future__ import annotations

import json
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(__file__))
from datasets import DATASETS, load_clean, make_split  # noqa: E402
from predict_esol_logp import MODEL_PATHS  # noqa: E402
from run_eval import RUNS_DIR, run_chemprop, score  # noqa: E402

SEED = 0
SPLIT = "random"
API_NAME = {"esol": "solubility", "lipophilicity": "logP", "freesolv": "hydration_energy", "tox21": "toxicity"}


def main():
    for name, api_key in API_NAME.items():
        ds = DATASETS[name]
        df = load_clean(name)
        tri, vai, tei = make_split(df, SPLIT, SEED)
        tr, va, te = df.iloc[tri], df.iloc[vai], df.iloc[tei]
        tag = f"api_{name}"
        pred = run_chemprop(ds, tr, va, te, SEED, tag)
        value = score(ds, te[ds.targets], pred)

        dest = MODEL_PATHS[api_key]
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copy(os.path.join(RUNS_DIR, tag, "out", "model_0", "best.pt"), dest)
        meta = dict(dataset=name, split=SPLIT, seed=SEED, n_test=len(te), metric=ds.metric,
                    value=round(value, 4), unit=ds.unit, epochs=30)
        with open(os.path.join(os.path.dirname(dest), "metadata.json"), "w") as f:
            json.dump(meta, f, indent=2)
        print(f"{name}: {ds.metric}={value:.3f} ({ds.unit}), n_test={len(te)} -> {dest}", flush=True)


if __name__ == "__main__":
    main()
