# Molecule Insight Frontend

A modern React frontend for your molecular property prediction project.

## Features

- Multi-page UI (Home, Predict, Models, About)
- Smooth page transitions with Framer Motion
- Minimal glassmorphism visual style with balanced dark color palette
- Predictor workflow for SMILES input
- API-first design with local fallback preview results

## Run Locally

1. Install Node.js (LTS).
2. Install dependencies:

   ```bash
   npm install
   ```

3. Start development server:

   ```bash
   npm run dev
   ```

## Backend API Contract

The predictor page tries:

- `POST /api/predict`

Payload:

```json
{
  "smiles": ["CCO", "CCCC"]
}
```

Expected response shape (matches your Python output):

```json
{
  "CCO": {
    "solubility": -0.12,
    "logP": 0.55,
    "hydration_energy": -3.1,
    "toxicity": {
      "NR_AR": { "probability": 0.13, "toxic": false }
    },
    "explanation": { "MolWt": 46.07 }
  }
}
```
