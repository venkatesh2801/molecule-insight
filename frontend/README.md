# Molecule Insight (front end)

React 18 and Vite. Three pages:

- **Predict** (`/`): a SMILES string in, solubility, lipophilicity, hydration free energy and 12 toxicity scores out.
  The molecule is read in the browser by RDKit's WebAssembly build and drawn as a skeletal formula that you can play with:
  drag an atom and the rest follows like jelly, click one to swap its element and see what that does to the chosen
  prediction. The numbers come from the Flask API. Each atom glows orange where it raises the chosen prediction and teal
  where it lowers it, and a list shows the atoms that matter most and that their shares add up to the answer.
- **Results** (`/results`): how well the models predict molecules they have not seen. Every figure is drawn from the
  evaluation runs in `results/`, and every sentence under a chart is computed from the same data.
- **Audit** (`/audit`): what was wrong with the first version, with the data behind each problem, and the checks the
  atom highlights had to pass (`/audit#highlights`).

## Run

```bash
npm install
npm run dev        # http://localhost:5173, proxies /api and /health to http://localhost:8001
npm test           # 22 tests: the drawing, the physics, the atom swaps and how API errors are worded (Node 20 or newer)
npm run build      # production build in dist/; the Flask API serves it when it exists (the Docker image does this)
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

- Tokens live in `src/styles/tokens.css`. Cobalt (`--model`) is the model's answer and anything you can press. Measured data
  and baselines stay grey (`--data`), so the model is the one coloured thing on a chart. Orange (`--up`) and teal (`--down`)
  appear together only to say which way an atom pushes an answer, and yellow is kept for warnings. Orange and teal were chosen to
  stay apart for red-green colour blindness, and the cobalt and ink text colours pass 4.5:1 on white.
- The molecule is not an RDKit drawing. `lib/rdkit.js` asks RDKit for 2D coordinates (CoordGen), bonds and charges, and
  `lib/skeleton.js` turns them into labels, bond paths and rings. `components/MoleculeStage.jsx` draws that as SVG, and
  `lib/softbody.js` moves it: bonds, angles and ring braces are springs, the dragged atom is held by the pointer, and every atom is
  tethered to its home position so a tangle always unravels. One animation loop writes the positions straight to the SVG, and
  React only builds the elements. With reduced motion on, nothing moves by itself and a released atom snaps home.
- Swapping an atom (`lib/swap.js`) edits one token of the SMILES string, so atom order stays the same. Only plain organic-subset
  atoms are offered, each swap is checked with RDKit first, and the change in the chosen prediction is asked of the API in
  one request when the menu opens.
- Charts are plain SVG and canvas, scaled with `d3-scale`; there is no chart library. Motion uses Framer Motion and follows
  the operating system's reduced-motion setting.
- Fonts (Archivo, Source Serif 4, JetBrains Mono) are self-hosted through `@fontsource-variable`, so the page makes no
  third-party requests.
