"""In-process Chemprop inference.

The API used to start the Chemprop command line once per model for every request, which meant
importing PyTorch four times and took about 20 seconds. Here each checkpoint is loaded once and
kept in memory, so a request only featurizes the molecules and runs a forward pass.

Predictions match the command line to float precision; tests/test_model_bank.py checks this.
"""
from __future__ import annotations

import threading
from typing import Dict, List, Sequence

import numpy as np
import torch
from chemprop import data, featurizers
from chemprop.models.utils import load_model, load_output_columns


class LoadedModel:
    """One trained Chemprop checkpoint, ready to predict."""

    def __init__(self, path: str):
        self.path = path
        self.model = load_model(path)
        self.model.eval()
        self.columns = load_output_columns(path)
        # Chemprop 2.x default atom features, the same ones `chemprop train` used.
        self.featurizer = featurizers.SimpleMoleculeMolGraphFeaturizer()
        expected = self.model.message_passing.W_i.in_features
        got = self.featurizer.atom_fdim + self.featurizer.bond_fdim
        if expected != got:
            raise RuntimeError(
                f"{path}: model expects {expected} input features but the default featurizer gives {got}. "
                "The checkpoint was trained with different featurization."
            )

    @torch.inference_mode()
    def predict(self, smiles: Sequence[str], batch_size: int = 64) -> np.ndarray:
        """Return an array of shape (n_molecules, n_tasks)."""
        points = [data.MoleculeDatapoint.from_smi(s) for s in smiles]
        # drop_last=False matters: Chemprop drops a final batch of one molecule by default (for batch norm
        # in training), which would silently lose the answer for 1, 65, 129, ... molecules.
        loader = data.build_dataloader(
            data.MoleculeDataset(points, self.featurizer), batch_size=batch_size, num_workers=0, shuffle=False, drop_last=False
        )
        chunks: List[torch.Tensor] = []
        for batch in loader:
            bmg, v_d, x_d, *_ = batch
            chunks.append(self.model(bmg, v_d, x_d))
        return torch.cat(chunks, 0).cpu().numpy()


class ModelBank:
    """Loads every model once and serialises predictions and explanations (they are CPU bound anyway)."""

    def __init__(self, paths: Dict[str, str]):
        self.paths = dict(paths)
        self.models: Dict[str, LoadedModel] = {}
        self.lock = threading.Lock()  # also taken by explanations, which are CPU bound too

    def load(self) -> "ModelBank":
        with self.lock:
            for name, path in self.paths.items():
                if name not in self.models:
                    self.models[name] = LoadedModel(path)
        return self

    def predict(self, smiles: Sequence[str]) -> Dict[str, np.ndarray]:
        self.load()
        with self.lock:
            return {name: model.predict(smiles) for name, model in self.models.items()}

    def columns(self, name: str):
        return self.models[name].columns
