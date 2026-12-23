import os
import sys

from rdkit import Chem
from rdkit.Chem import Descriptors

_HERE = os.path.dirname(os.path.abspath(__file__))
if _HERE not in sys.path:
    sys.path.insert(0, _HERE)

# Paths are relative to the repository root (the directory the API runs from).
MODEL_PATHS = {
    "solubility": "main/models/esol_model/fold_0/model_0/model_v2.pt",
    "logP": "main/models/lipophilicity_model/fold_0/model_0/model_v2.pt",
    "hydration_energy": "main/models/freesolv_model/fold_0/model_0/model_v2.pt",
    "toxicity": "main/models/tox21_model/fold_0/model_0/model_v2.pt",
}


def valid_smiles(s):
    return Chem.MolFromSmiles(s) is not None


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


_BANK = None


def get_bank():
    """The shared in-memory models. Loaded on first use and then reused for every request."""
    global _BANK
    if _BANK is None:
        from model_bank import ModelBank  # imported lazily so importing this module stays cheap

        _BANK = ModelBank(MODEL_PATHS)
    return _BANK.load()


def warm_up():
    """Load every model now, so a broken checkpoint is reported at start-up and the first request is fast."""
    get_bank()


def predict(smiles_list):
    # Only valid SMILES go to the models, so prediction rows stay aligned with this list.
    valid = [s for s in smiles_list if valid_smiles(s)]
    if not valid:
        return {}

    bank = get_bank()
    preds = bank.predict(valid)
    tox_columns = bank.columns("toxicity") or [f"pred_{i}" for i in range(preds["toxicity"].shape[1])]

    output = {}
    for i, smi in enumerate(valid):
        result = {
            "solubility": float(preds["solubility"][i, 0]),  # log(mol/L)
            "logP": float(preds["logP"][i, 0]),  # Lipophilicity dataset: logD
            "hydration_energy": float(preds["hydration_energy"][i, 0]),  # kcal/mol
        }

        result["toxicity"] = {
            col: {"probability": float(preds["toxicity"][i, j]), "toxic": float(preds["toxicity"][i, j]) > 0.5}
            for j, col in enumerate(tox_columns)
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