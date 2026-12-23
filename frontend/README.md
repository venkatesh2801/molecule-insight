# Molecule Insight (front end)

React 18 and Vite. Three pages:

- **Predict** (`/`): a SMILES string in, solubility, lipophilicity, hydration free energy and 12 toxicity scores out.
  The molecule is drawn in the browser by RDKit's WebAssembly build. The numbers come from the Flask API. Under the
  drawing, "Why the model says this" shades each atom by how much it pushes the chosen prediction up (magenta) or down
  (green), lists the atoms that matter most, and shows that the shares add up to the answer.
- **Results** (`/results`): how well the models predict molecules they have not seen. Every figure is drawn from the
  evaluation runs in `results/`, and every sentence under a chart is computed from the same data.
- **Audit** (`/audit`): what was wrong with the first version, with the data behind each problem, and the checks the
  atom highlights had to pass (`/audit#highlights`).

## Run

```bash
npm install
npm run dev        # http://localhost:5173, proxies /api and /health to http://localhost:8001
npm run build      # production build in dist/
```

Start the API from the repository root with `python main/app.py` (port 8001). The coloured dot in the navigation bar shows
whether the API is reachable and whether its models loaded.

## What the API must return

`POST /api/predict` with `{"smiles": ["CCO", "c1ccccc1"]}` returns one entry per SMILES string:

```json
{
  "CCO": {
    "solubility": -0.22,
    "logP": 0.54,
    "hydration_energy": -3.58,
    "toxicity": { "NR-AR": { "probability": 0.01, "toxic": false } },
    "explanation": { "MolWt": 46.07 }
  }
}
```

A missing model returns HTTP 503 `{"error": "model_unavailable", "detail": "..."}` and a crash returns 500. The page shows
the reason. There is no fallback prediction anywhere in the front end: when the API is offline, the example molecules show
their saved model output with its date, and any other molecule shows an error.

`POST /api/explain` with `{"smiles": "CCO"}` (one string) returns how much each atom moves each output:

```json
{
  "smiles": "CCO",
  "atoms": ["C", "C", "O"],
  "method": "integrated gradients on the model inputs",
  "outputs": {
    "solubility": { "unit": "log(mol/L)", "baseline": -0.84, "value": -0.22, "contributions": [0.07, 0.13, 0.42], "error": 0.00007 },
    "logP": { "...": "same fields, unit logD" },
    "hydration_energy": { "...": "same fields, unit kcal/mol" },
    "toxicity": { "NR-AR": { "unit": "log-odds", "probability": 0.01, "baseline": -3.09, "value": -4.57, "contributions": [], "error": 0.0015 } }
  }
}
```

`atoms` and every `contributions` list follow the atom order of the SMILES string that was sent, which is also RDKit's atom
order in the browser. The page checks that the symbols match the ones it drew and hides the colours if they do not.
`baseline + sum(contributions)` equals `value` up to `error`. Unreadable input returns 400 `invalid_smiles`, a molecule
of more than 150 atoms 400 `molecule_too_large`, and a missing model 503. The saved example molecules carry their
explanation too, but it is used only for the exact SMILES string it was computed from.

## Where the numbers on Results and Audit come from

`src/data/*.json` is generated, not typed in:

```bash
python main/scripts/export_frontend_data.py              # evaluation, reference ranges, audit data, atom-highlight checks
python main/scripts/export_frontend_data.py --examples   # also re-run the models for the saved examples (needs the trained models)
```

`explain.json` holds the checks written by `main/scripts/explain_eval.py` (Audit page) and `scale`, the share in each
output's own unit that draws a full-size halo: the 90th percentile of the absolute atom shares over the held-out test
molecules, so equal effects look equal in every molecule.

Verdicts such as "ahead", "tie" and "behind", the percentages and the seed counts are computed in `src/lib/evaluation.js`
from those files. A win or loss needs a gap larger than the seed-to-seed spread.

## Design notes

- Tokens live in `src/styles/tokens.css`. Magenta always means a model's answer, blue means measured data or the random-forest
  baseline, and amber means caution. They are not used for anything else, with one extension: inside the atom explanation
  magenta means "pushes the prediction up" and green (`--pull`) means "pulls it down". While the halos are on, element
  colours on the drawing step aside so those are the only colours there.
- The halos are a separate SVG laid over RDKit's drawing (`AtomHalos.jsx`). Real RDKit highlights would change its scale, so
  RDKit is asked only for the centre of each atom, through an invisible highlight per atom that `lib/rdkit.js` reads and
  strips. Radii use an ease-out tween: a spring can swing a radius below zero, which SVG rejects.
- Charts are plain SVG and canvas, scaled with `d3-scale`; there is no chart library. Motion uses Framer Motion and follows
  the operating system's reduced-motion setting.
- Fonts (Archivo, Source Serif 4, JetBrains Mono) are self-hosted through `@fontsource-variable`, so the page makes no
  third-party requests.
