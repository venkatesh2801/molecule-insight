# Molecule Insight (front end)

React 18 and Vite. Three pages:

- **Predict** (`/`): a SMILES string in, solubility, lipophilicity, hydration free energy and 12 toxicity scores out.
  The molecule is drawn in the browser by RDKit's WebAssembly build. The numbers come from the Flask API.
- **Results** (`/results`): how well the models predict molecules they have not seen. Every figure is drawn from the
  evaluation runs in `results/`, and every sentence under a chart is computed from the same data.
- **Audit** (`/audit`): what was wrong with the first version, with the data behind each problem.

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

## Where the numbers on Results and Audit come from

`src/data/*.json` is generated, not typed in:

```bash
python main/scripts/export_frontend_data.py              # evaluation, reference ranges, audit data
python main/scripts/export_frontend_data.py --examples   # also re-run the models for the saved examples (needs the trained models)
```

Verdicts such as "ahead", "tie" and "behind", the percentages and the seed counts are computed in `src/lib/evaluation.js`
from those files. A win or loss needs a gap larger than the seed-to-seed spread.

## Design notes

- Tokens live in `src/styles/tokens.css`. Magenta always means a model's answer, blue means measured data or the random-forest
  baseline, and amber means caution. They are not used for anything else.
- Charts are plain SVG and canvas, scaled with `d3-scale`; there is no chart library. Motion uses Framer Motion and follows
  the operating system's reduced-motion setting.
- Fonts (Archivo, Source Serif 4, JetBrains Mono) are self-hosted through `@fontsource-variable`, so the page makes no
  third-party requests.
