"""Dataset registry, cleaning and the two split strategies.

Splits
- ``random``:   80/10/10, seeded. Different seeds give different splits, so the
                spread over seeds includes split-to-split variance.
- ``scaffold``: deterministic Bemis-Murcko scaffold split (largest scaffold
                groups go to train, the rarest to test), the MoleculeNet
                convention. Same split for every seed, so the spread over
                seeds is model-initialisation variance only.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Dict, List, Tuple

import numpy as np
import pandas as pd
from rdkit import Chem, RDLogger
from rdkit.Chem.Scaffolds import MurckoScaffold
from sklearn.model_selection import train_test_split

RDLogger.DisableLog("rdApp.*")

RAW_DIR = os.path.join("main", "data", "raw")

TOX21_TASKS = [
    "NR-AR", "NR-AR-LBD", "NR-AhR", "NR-Aromatase", "NR-ER", "NR-ER-LBD",
    "NR-PPAR-gamma", "SR-ARE", "SR-ATAD5", "SR-HSE", "SR-MMP", "SR-p53",
]


@dataclass(frozen=True)
class Dataset:
    name: str
    targets: List[str]
    task: str  # "regression" or "classification"
    metric: str  # "rmse" or "auc"
    unit: str


DATASETS: Dict[str, Dataset] = {
    "esol": Dataset("esol", ["measured log solubility in mols per litre"], "regression", "rmse", "log(mol/L)"),
    "freesolv": Dataset("freesolv", ["hydration_energy"], "regression", "rmse", "kcal/mol"),
    "lipophilicity": Dataset("lipophilicity", ["exp"], "regression", "rmse", "logD (unitless)"),
    "tox21": Dataset("tox21", TOX21_TASKS, "classification", "auc", "ROC-AUC, mean over 12 tasks"),
}


def load_clean(name: str) -> pd.DataFrame:
    """Load raw CSV, keep smiles + targets, drop invalid SMILES and unlabelled rows."""
    ds = DATASETS[name]
    df = pd.read_csv(os.path.join(RAW_DIR, f"{name}.csv"))
    df = df[["smiles"] + ds.targets].copy()
    df["smiles"] = df["smiles"].astype(str).str.strip()
    df = df[df["smiles"].map(lambda s: Chem.MolFromSmiles(s) is not None)]
    df = df.dropna(how="all", subset=ds.targets)  # never fill: NaN means not measured
    return df.reset_index(drop=True)


def scaffold_of(smiles: str) -> str:
    return MurckoScaffold.MurckoScaffoldSmiles(smiles=smiles, includeChirality=False)


def scaffold_split(df: pd.DataFrame, frac_train: float = 0.8, frac_val: float = 0.1) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    groups: Dict[str, List[int]] = {}
    for i, smi in enumerate(df["smiles"]):
        groups.setdefault(scaffold_of(smi), []).append(i)
    # largest groups first; ties broken by first index so the split is deterministic
    ordered = sorted(groups.values(), key=lambda idx: (-len(idx), idx[0]))
    n = len(df)
    train, val, test = [], [], []
    for idx in ordered:
        if len(train) + len(idx) <= frac_train * n:
            train += idx
        elif len(val) + len(idx) <= frac_val * n:
            val += idx
        else:
            test += idx
    return np.array(sorted(train)), np.array(sorted(val)), np.array(sorted(test))


def random_split(df: pd.DataFrame, seed: int) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    idx = np.arange(len(df))
    train, rest = train_test_split(idx, test_size=0.2, random_state=seed)
    val, test = train_test_split(rest, test_size=0.5, random_state=seed)
    return np.sort(train), np.sort(val), np.sort(test)


def make_split(df: pd.DataFrame, split: str, seed: int):
    if split == "random":
        return random_split(df, seed)
    if split == "scaffold":
        return scaffold_split(df)
    raise ValueError(f"unknown split {split!r}")
