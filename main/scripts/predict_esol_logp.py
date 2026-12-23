import math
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


class ExplainRefused(ValueError):
    """A molecule the explainer will not handle. `code` is the error name the API reports."""

    def __init__(self, message, code="invalid_smiles"):
        super().__init__(message)
        self.code = code


_EXPLAINERS = None
MAX_EXPLAIN_ATOMS = 150  # explanations cost about one forward and backward pass per atom, so very large inputs are refused
UNITS = {"solubility": "log(mol/L)", "logP": "logD", "hydration_energy": "kcal/mol"}


def _get_explainers():
    global _EXPLAINERS
    if _EXPLAINERS is None:
        from explain import AtomExplainer  # lazy, like get_bank

        _EXPLAINERS = {name: AtomExplainer(model) for name, model in get_bank().models.items()}
    return _EXPLAINERS


def explain(smiles):
    """How much each atom of one molecule moves each prediction (see explain.py for the method).

    Atoms are listed in the order of the SMILES string given, the same order RDKit uses in the browser. Every
    list of contributions has one number per atom, in the unit of the output (log-odds for the toxicity assays),
    and baseline + sum(contributions) equals value up to `error`.
    """
    mol = Chem.MolFromSmiles(smiles)
    if mol is None or mol.GetNumAtoms() == 0:
        raise ExplainRefused(f"Cannot read SMILES: {smiles!r}")
    if mol.GetNumAtoms() > MAX_EXPLAIN_ATOMS:
        raise ExplainRefused(f"The molecule has {mol.GetNumAtoms()} atoms; explanations are limited to {MAX_EXPLAIN_ATOMS}.", code="molecule_too_large")

    bank = get_bank()
    explainers = _get_explainers()
    with bank.lock:
        explained = {name: explainers[name].explain_mol(mol, smiles) for name in MODEL_PATHS}

    def pack(task, unit):
        return {
            "unit": unit,
            "baseline": round(task.baseline, 4),
            "value": round(task.value, 4),
            "contributions": [round(x, 4) for x in task.contributions],
            "error": round(task.error, 5),
        }

    outputs = {name: pack(next(iter(explained[name].tasks.values())), UNITS[name]) for name in UNITS}
    toxicity = {}
    for column, task in explained["toxicity"].tasks.items():
        entry = pack(task, "log-odds")
        entry["probability"] = round(1.0 / (1.0 + math.exp(-task.value)), 4)
        toxicity[column] = entry
    outputs["toxicity"] = toxicity
    return {
        "smiles": smiles,
        "atoms": explained["solubility"].atoms,
        "method": "integrated gradients on the model inputs",
        "outputs": outputs,
    }


if __name__ == "__main__":
    predict([
        "CCO",
        "CCCC",
        "c1ccccc1",
        "CC(=O)O",
        "CC"
    ])