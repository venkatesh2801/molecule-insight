import sys
import subprocess
import pandas as pd
import json
import os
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


def run_prediction(model_dir, output_file):
    subprocess.run([
        sys.executable,
        "-m", "chemprop.cli.main",
        "predict",
        "--test-path", "temp_smiles.csv",
        "--model-paths", model_dir,
        "--output", output_file,
        "--multi-hot-atom-featurizer-mode", "v1"
    ], check=True)


def predict(smiles_list):
    df = pd.DataFrame({"smiles": smiles_list})
    df.to_csv("temp_smiles.csv", index=False)

    models = MODEL_PATHS

    preds = {}

    for name, model_dir in models.items():
        output_file = f"{name}_preds.csv"
        run_prediction(model_dir, output_file)
        preds[name] = pd.read_csv(output_file)

    output = {}

    for i, smi in enumerate(smiles_list):
        if not valid_smiles(smi):
            continue

        result = {
            "solubility": float(preds["solubility"].iloc[i, 1]),
            "logP": float(preds["logP"].iloc[i, 1]),
            "hydration_energy": float(preds["hydration_energy"].iloc[i, 1]),
        }

        # 🔥 Toxicity (with threshold)
        tox_row = preds["toxicity"].iloc[i]
        tox_dict = {}

        for col in preds["toxicity"].columns[1:]:
            prob = float(tox_row[col])
            tox_dict[col] = {
                "probability": prob,
                "toxic": prob > 0.5
            }

        result["toxicity"] = tox_dict

        # 🔥 NEW: Add explanation
        result["explanation"] = get_descriptors(smi)

        output[smi] = result

    print(json.dumps(output, indent=2))
    return output


if __name__ == "__main__":
    predict([
        "CCO",
        "CCCC",
        "c1ccccc1",
        "CC(=O)O",
        "CC"
    ])