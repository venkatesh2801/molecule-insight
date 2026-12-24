# Molecule Insight: molecular property prediction with graph neural networks

![CI](https://github.com/venkatesh2801/molecule-insight/actions/workflows/ci.yml/badge.svg)

![Bisphenol A in the app: hover an atom, drag it, swap an OH for NH2, undo, then look at lipophilicity](docs/demo.gif)

Type a SMILES string and get four properties from Chemprop message-passing networks: aqueous solubility, lipophilicity,
hydration free energy and 12 toxicity assays. The molecule is a piece of jelly you can play with. Drag an atom and the rest
follows, click one to swap its element and see how each answer moves, and see which atoms push a prediction up or down.
Behind it are a Flask API and a React page.

The interesting part of this repository is the evaluation: it audits the standard MoleculeNet pipeline, fixes two
data bugs, and measures how much random splits, leaked benchmarks and single seeds flatter the numbers.

| Results: Chemprop against a random forest, per split and seed | Audit: what was wrong, and what is fixed |
| --- | --- |
| ![The Results page](docs/results.png) | ![The Audit page](docs/audit.png) |

## Run it

The web page and the four trained models are one Docker image. The first build downloads PyTorch and takes a few minutes.

```bash
docker build -t molecule-insight .
docker run --rm -p 7860:7860 molecule-insight
```

Then open <http://localhost:7860>. The four model files the app serves (1.3 MB each) are committed, so nothing else needs
downloading. The API refuses more than 100 molecules per request and SMILES strings over 1,000 characters.

To work on the code, run the two halves separately:

```bash
pip install -r requirements.txt
python main/app.py                           # API on port 8001; loads the models at start-up, /health says whether they loaded
cd frontend && npm install && npm run dev    # page on port 5173, forwards /api to port 8001
```

Every number below states its split, seed count and units. All runs: Chemprop 2.3.1, default architecture,
30 epochs, CPU, untuned. Mean +/- sample sd over seeds.

## Results

**Random vs scaffold split, with baselines** (5 seeds; for the random split the seed changes the split and the model,
for the scaffold split the split is fixed and the seed changes the model only).
Source: [`results/eval_summary.md`](results/eval_summary.md), per-run rows in [`results/eval_results.csv`](results/eval_results.csv).

| Dataset (test n) | Metric | Split | Predict-the-mean | Random forest (Morgan) | Chemprop |
| --- | --- | --- | --- | --- | --- |
| FreeSolv (65) | RMSE, kcal/mol | random | 3.89 +/- 0.54 | 2.07 +/- 0.68 | **1.70 +/- 0.14** |
| FreeSolv (65) | RMSE, kcal/mol | scaffold | 5.56 | 5.34 +/- 0.01 | **2.84 +/- 0.12** |
| ESOL (113-114) | RMSE, log10 mol/L | random | 2.09 +/- 0.12 | 1.14 +/- 0.08 | **0.72 +/- 0.03** |
| ESOL (113-114) | RMSE, log10 mol/L | scaffold | 2.29 | 1.81 +/- 0.00 | **1.02 +/- 0.02** |
| Lipophilicity (420) | RMSE, logD | random | 1.21 +/- 0.07 | 0.83 +/- 0.05 | **0.63 +/- 0.04** |
| Lipophilicity (420) | RMSE, logD | scaffold | 1.17 | 0.92 +/- 0.00 | **0.69 +/- 0.01** |
| Tox21 (783) | mean ROC-AUC, 12 tasks | random | n/a | **0.807 +/- 0.017** | 0.801 +/- 0.009 |
| Tox21 (783) | mean ROC-AUC, 12 tasks | scaffold | n/a | **0.728 +/- 0.002** | 0.715 +/- 0.003 |

- On random splits Chemprop beats the forest on ESOL and Lipophilicity. On FreeSolv the gap (1.70 vs 2.07) is smaller than
  the forest's own seed-to-seed spread (0.68), and Chemprop is ahead in only 3 of 5 paired seeds, so treat it as a tie.
- On scaffold splits Chemprop beats the forest on all three regression sets, most clearly on FreeSolv, where the forest is
  barely better than predicting the mean.
- On Tox21 the GNN has no advantage over the forest: a tie on random splits, and behind on scaffold splits (0.715 vs 0.728).
- Here a win or loss means the gap between the two means is larger than the bigger of the two seed-to-seed standard
  deviations; anything smaller is called a tie.
- Scaffold splits cost 9% (Lipophilicity) to 67% (FreeSolv) in RMSE and 0.086 in Tox21 AUC.
  The scaffold-split sd excludes split-to-split variance, since the split is a single deterministic one.

**Cross-dataset: train on AqSolDB, test on ESOL** (RMSE, log10 mol/L, test = all 1,128 ESOL molecules).
Source: [`results/cross_dataset.md`](results/cross_dataset.md).

| Training data | Predict-the-mean | Random forest | Chemprop | Seeds |
| --- | --- | --- | --- | --- |
| AqSolDB with ESOL molecules kept (n=9,980) | 2.10 | 0.63 +/- 0.04 | 0.53 +/- 0.01 | 3 |
| AqSolDB with ESOL molecules removed (n=8,764) | 2.10 | 1.27 +/- 0.01 | **0.67 +/- 0.02** | 5 |

All 1,128 ESOL molecules are also in AqSolDB (matched on InChIKey connectivity), so evaluating an AqSolDB-trained model
on ESOL without removing them tests memorisation: it halves the random forest's error. Error also grows for ESOL molecules
far from the training set ([`results/cross_dataset_similarity.md`](results/cross_dataset_similarity.md)).

**Uncertainty: does a 5-model ensemble tell you when to distrust a prediction?**
Source: [`results/uncertainty.md`](results/uncertainty.md). Regression sets, 5 Chemprop models per setting (seeds only), test sets as above.

- Ensembling barely helps accuracy: 1-3% lower RMSE than a single model.
- The ensemble standard deviation is a weak error predictor: Spearman correlation with absolute error is 0.02 to 0.21
  (the 95% bootstrap interval includes 0 for FreeSolv and for ESOL scaffold). It is **not** a calibrated error bar:
  mean +/- 1.96 sd covers only 20-46% of true values, not 95%.
- As a coarse flag it does separate easy from hard molecules: the 20% with the highest ensemble sd have RMSE 0.82 vs 0.62
  (ESOL, random split), 0.92 vs 0.55 (Lipophilicity, random) and 0.83 vs 0.59 (AqSolDB to ESOL, n=1,128).
  Low similarity to the training set (max Tanimoto) flags error about as well, with one model and no ensemble.

**Atom highlights: do they say something true about the model?**
Source: [`results/explain_faithfulness.md`](results/explain_faithfulness.md). The Predict page and `POST /api/explain` split each
prediction over the atoms with integrated gradients on the model's inputs (`main/scripts/explain.py`). The atom shares plus the
output for an all-zero graph add up to the prediction (largest gap 0.005 log mol/L, 0.007 logD, 0.06 kcal/mol and 0.036 log-odds).
There is no ground truth for which atoms a network uses, so the shares are held to checks that can fail. Held-out test molecules of the
seed-0 random split, one served model per dataset plus two models retrained with other seeds; Spearman correlations are taken inside
each molecule and averaged over molecules (Tox21: mean over its 12 assays, range in brackets).

| Output (held-out molecules) | Highlights vs deleting each atom | Same, shuffled | Sizes vs an untrained network | Retrained seeds | Top atom beats a typical atom |
| --- | --- | --- | --- | --- | --- |
| Solubility, ESOL (113) | 0.69 | 0.02 | -0.01 | 0.89 | 96% |
| Lipophilicity, logD (420) | 0.71 | 0.00 | 0.03 | 0.85 | 84% |
| Hydration energy, FreeSolv (61) | 0.53 | 0.00 | 0.17 | 0.86 | 67% |
| Toxicity, Tox21 (12 assays) (781) | 0.78 (0.76 to 0.80) | 0.00 (-0.01 to 0.00) | -0.03 (-0.22 to 0.26) | 0.85 (0.83 to 0.88) | 94% (93% to 96%) |

- Deleting an atom and re-running the model orders a molecule's atoms like the highlights do (0.53 to 0.78); the same highlights
  shuffled give 0.00. Models retrained with other seeds highlight the same atoms (0.85 to 0.89).
- Polar atoms (N, O) are credited in the textbook direction compared with carbon in 99%, 100% and 100% of molecules (solubility,
  lipophilicity, hydration energy). A network of the same shape with random weights gets 48%, 50% and 57%, which is chance.
- The weakest case is FreeSolv, with 61 checkable test molecules: the highest-share atom beats a typical atom in 67% of them.
- What it does not show: deleting an atom leaves a graph that is not a real molecule, so these are checks of the model's behaviour,
  not of chemistry, and a highlight is faithful to a weak model as well (the weakest Tox21 assay, NR-ER, has a ROC-AUC of
  0.72 +/- 0.02 over 5 seeds on the random split).

## Pipeline bugs found and fixed

Details in [`results/step1_data_fix.md`](results/step1_data_fix.md).

1. **FreeSolv targets were z-scored.** DeepChem's loader normalises regression targets and returns the transformer that
   undoes it; the original script discarded it, so the CSV held values with std 1.0 instead of kcal/mol
   (range -5.7 to 1.9 instead of -25.5 to 3.4). Data is now read from the original MoleculeNet files.
2. **Tox21 treated untested assays as negative.** The measured-label mask was dropped and missing cells were filled with 0
   (0% missing, where real Tox21 has 7-26% per assay). Missing labels are now kept blank and masked in the loss.
   On one split (seed 42, Chemprop, 3 seeds) zero-filling lowered AUC from 0.832 to 0.816, or 0.798 when scored the old way.
3. **The API invented predictions** from SMILES length and character counts whenever the model failed to load, and the
   React page had its own copy. Both are removed: the API now returns 503/500 with the reason, and `/health` reports the real state.
4. The old FreeSolv figure (about 1.05 kcal/mol after rescaling) could not be reproduced with Chemprop 2.3.1; the
   retrained models give 1.70 +/- 0.14 across 5 random splits. The cause was not isolated.
5. `python -m chemprop.cli.main` is a silent no-op in Chemprop 2.3.1. The code now calls the entry point directly.
6. **Every API request took about 20 s**, because each one started four Chemprop subprocesses that reloaded PyTorch and the
   checkpoints. The models now load once, in-process, when the server starts (about 3 s), and a request takes about 12 ms
   on a 4-core CPU. Over 120 output numbers, the largest difference from the old path is 2.4e-07.
   One trap on the way: Chemprop's dataloader drops a final batch of one molecule by default, which silently lost the answer for
   1, 65, 129... molecules; `tests/test_model_bank.py` covers those batch sizes.

## Reproduce

```bash
pip install -r requirements.txt
python test/download_moleculenet.py        # FreeSolv + Tox21 from the original MoleculeNet files
python main/scripts/download_aqsoldb.py    # AqSolDB (MIT licence)
python main/scripts/run_eval.py            # full sweep: ~1.5 h on 4 CPU cores
python main/scripts/cross_dataset.py       # AqSolDB -> ESOL: ~40 min
python main/scripts/cross_dataset_similarity.py
python main/scripts/uncertainty.py --train-missing   # ensemble analysis: ~15 min after the two runs above
python main/scripts/train_api_models.py    # builds the 4 models the API serves: ~5 min
python main/scripts/explain_eval.py --extra-seeds 2   # checks the atom highlights; trains 8 more models: ~35 min
python main/scripts/export_frontend_data.py --examples  # refresh the JSON the front end reads (needs the models)
python -m pytest -q tests                  # no PyTorch needed (see requirements-ci.txt)
```

The four models the app serves (`main/models/*/fold_0/model_0/model_v2.pt`) are committed so a clone can run. Every other
checkpoint, such as those under `runs/`, is git-ignored; `train_api_models.py` regenerates the four. How to start the app is
under Run it above.

The front end has three pages: Predict (a SMILES string in, four properties out, with the molecule drawn in the browser by
RDKit's WebAssembly build), Results (every figure above, drawn from the evaluation runs) and Audit (what was wrong with the
first version, with the data behind each problem). The Results and Audit pages read JSON files in `frontend/src/data/`, which
`python main/scripts/export_frontend_data.py` regenerates from `results/` and the datasets (add `--examples` to also re-run the
saved example predictions, which needs the trained models). Tests that load the models are skipped when they are absent;
`RUN_SLOW_TESTS=1` adds a check that the in-process predictions match the old command-line path.

## Layout

| Path | What it is |
| --- | --- |
| `main/scripts/datasets.py` | dataset registry, cleaning, random and Bemis-Murcko scaffold splits |
| `main/scripts/run_eval.py` | Chemprop vs random forest vs mean, many splits and seeds |
| `main/scripts/cross_dataset*.py` | AqSolDB to ESOL experiment and similarity analysis |
| `main/scripts/uncertainty.py` | ensemble spread and similarity vs real error |
| `main/scripts/predict_esol_logp.py` | inference used by the API (formats the response) |
| `main/scripts/model_bank.py` | loads the four checkpoints once and predicts in-process |
| `main/scripts/explain.py` | per-atom explanations: integrated gradients on the model inputs |
| `main/scripts/explain_eval.py` | the checks the explanations must pass (deleting atoms, shuffled and untrained controls, retrained models) |
| `main/scripts/export_frontend_data.py` | writes the JSON the Results and Audit pages draw from |
| `main/app.py` | Flask API: `GET /health`, `POST /api/predict`, `POST /api/explain`; also serves the built page when `frontend/dist` exists |
| `main/models/` | the four trained models the API serves, with their training arguments |
| `frontend/` | React + Vite app: Predict, Results and Audit pages |
| `Dockerfile` | one image: builds the page, installs CPU PyTorch, runs the app with gunicorn |
| `docs/` | the recording and screenshots at the top of this file |
| `tests/` | data sanity, split properties, API failure behaviour, connectivity keys, batch-size checks for inference |
| `results/` | all result tables and per-run CSVs |

## Limitations

- Models are untuned (default Chemprop, 30 epochs, one architecture). Rankings could change with tuning.
- Test sets are small for FreeSolv (65) and ESOL (113); one scaffold split is one draw of a scaffold split.
- The atom highlights show what the model reacts to, not proven chemistry, and they are checked on one trained model per
  dataset (plus two retrained ones). The `explanation` field of `/api/predict` is still plain RDKit descriptors; the atom
  shares come from `/api/explain`.
- The API serves single models trained on a seed-0 random split and returns no uncertainty; the analysis above shows that raw
  ensemble spread would not be a trustworthy error bar.
