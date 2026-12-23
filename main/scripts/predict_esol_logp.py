import sys
import subprocess
import pandas as pd
import json
import os
import tempfile
from rdkit import Chem
from rdkit.Chem import Descriptors

# Paths are relative to the repository root (the directory the API runs from).
MODEL_PATHS = {
    "solubility": "main/models/esol_model/fold_0/model_0/model_v2.pt",
    "logP": "main/models/lipophilicity_model/fold_0/model_0/model_v2.pt",
    "hydration_energy": "main/models/freesolv_model/fold_0/model_0/model_v2.pt",
    "toxicity": "main/models/tox21_model/fold_0/model_0/model_v2.pt",
}


def valid_smiles(s):
    return Chem.MolFromSmiles(s) is not None


# 🔥 NEW: Descriptor function
def get_descriptors(smiles):
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        return {}

    return {
        "MolWt": Descriptors.MolWt(mol),
        "LogP_rdkit": Descriptors.MolLogP(mol),
        "NumHDonors": Descriptors.NumHDonors(mol),
        "NumHAcceptors": Descriptors.NumHAcceptors(mol),
        "TPSA": Descriptors.TPSA(mol),
        "NumRotatableBonds": Descriptors.NumRotatableBonds(mol),
        "RingCount": Descriptors.RingCount(mol)
    }


# `python -m chemprop.cli.main` silently does nothing in Chemprop 2.3.1 (the module has no
# __main__ guard), so call the entry point function directly.
CHEMPROP_CMD = [sys.executable, "-c", "from chemprop.cli.main import main; main()"]


def run_prediction(model_path, smiles_csv, output_file):
    subprocess.run(
        [
            *CHEMPROP_CMD,
            "predict",
            "--test-path", smiles_csv,
            "--model-paths", model_path,
            "--output", output_file,
            "--num-workers", "0",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
    )


def predict(smiles_list):
    # Only valid SMILES go to the models, so prediction rows stay aligned with this list.
    valid = [s for s in smiles_list if valid_smiles(s)]
    if not valid:
        return {}

    preds = {}
    with tempfile.TemporaryDirectory() as tmp:
        smiles_csv = os.path.join(tmp, "smiles.csv")
        pd.DataFrame({"smiles": valid}).to_csv(smiles_csv, index=False)

        for name, model_path in MODEL_PATHS.items():
            output_file = os.path.join(tmp, f"{name}_preds.csv")
            run_prediction(model_path, smiles_csv, output_file)
            preds[name] = pd.read_csv(output_file)

    output = {}
    for i, smi in enumerate(valid):
        result = {
            "solubility": float(preds["solubility"].iloc[i, 1]),  # log(mol/L)
            "logP": float(preds["logP"].iloc[i, 1]),  # Lipophilicity dataset: logD
            "hydration_energy": float(preds["hydration_energy"].iloc[i, 1]),  # kcal/mol
        }

        tox_row = preds["toxicity"].iloc[i]
        result["toxicity"] = {
            col: {"probability": float(tox_row[col]), "toxic": float(tox_row[col]) > 0.5}
            for col in preds["toxicity"].columns[1:]
        }

        # Plain RDKit descriptors, not a model explanation.
        result["explanation"] = get_descriptors(smi)
        output[smi] = result

    return output


if __name__ == "__main__":
    predict([
        "CCO",
        "CCCC",
        "c1ccccc1",
        "CC(=O)O",
        "CC"
    ])