"""Atom-level explanations for the trained Chemprop models.

The method is integrated gradients on the model's inputs. Chemprop describes every atom and every bond with a
vector of numbers (element, charge, ring membership, bond order and so on). We start from a graph whose atoms
and bonds carry all-zero vectors, scale every vector up from 0 to its real value in small steps, and add up how
much each input pushed the output along the way. The credit for a bond is split equally between its two atoms.

What you get, for every output of a model:

    output for the all-zero graph + the shares of all atoms = output for this molecule

The sum holds up to numerical integration, and `TaskExplanation.error` reports how far off it was. Regression
outputs are in the property's own unit. Toxicity outputs are log-odds, the number before the sigmoid, because
the probability flattens near 0 and 1 and would hide the differences between atoms.

A share says how much the model's answer depends on an atom and the bonds around it. It is not a measurement of
the chemistry. `explain_eval.py` tests how well the shares predict what happens when atoms are removed.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List

import numpy as np
import torch
from chemprop.data.collate import BatchMolGraph
from chemprop.data.molgraph import MolGraph
from rdkit import Chem

from model_bank import LoadedModel


@dataclass
class TaskExplanation:
    """How one output of one model splits over the atoms of one molecule."""

    baseline: float  # output for the all-zero graph, in the output's own unit (log-odds for toxicity)
    value: float  # output for this molecule, same unit
    contributions: List[float]  # one per atom, in the atom order of the input SMILES
    error: float  # |baseline + sum(contributions) - value|, the numerical integration error


@dataclass
class MoleculeExplanation:
    smiles: str
    atoms: List[str]  # element symbols, same order as `contributions`
    tasks: Dict[str, TaskExplanation]


def raw_output(model, bmg: BatchMolGraph) -> torch.Tensor:
    """Model output before any sigmoid, in the output's own unit. Shape (n_molecules, n_tasks)."""
    pooled = model.fingerprint(bmg, None, None)
    predictor = model.predictor
    out = predictor.ffn(pooled)
    classifier = type(predictor).__name__.startswith("BinaryClassification")
    return out if classifier else predictor.output_transform(out)


def subgraph(mg: MolGraph, keep: np.ndarray) -> MolGraph:
    """The graph with the atoms where `keep` is False, and every bond touching them, removed."""
    keep = np.asarray(keep, dtype=bool)
    new_index = -np.ones(len(keep), dtype=int)
    new_index[keep] = np.arange(int(keep.sum()))
    surviving = keep[mg.edge_index[0]] & keep[mg.edge_index[1]]
    edges = mg.E[surviving]
    edge_index = new_index[mg.edge_index[:, surviving]]
    # Chemprop stores the two directions of a bond next to each other, and both survive together.
    rev_edge_index = np.arange(len(edges)).reshape(-1, 2)[:, ::-1].ravel()
    return MolGraph(mg.V[keep], edges, edge_index, rev_edge_index)


class AtomExplainer:
    """Splits the outputs of one loaded Chemprop model over the atoms of a molecule."""

    def __init__(self, loaded: LoadedModel, steps: int = 64):
        self.loaded = loaded
        self.model = loaded.model
        self.steps = steps
        self.columns = loaded.columns

    def explain(self, smiles: str) -> MoleculeExplanation:
        mol = Chem.MolFromSmiles(smiles)
        if mol is None or mol.GetNumAtoms() == 0:
            raise ValueError(f"Cannot read SMILES: {smiles!r}")
        return self.explain_mol(mol, smiles)

    def explain_mol(self, mol: Chem.Mol, smiles: str = "") -> MoleculeExplanation:
        mg = self.loaded.featurizer(mol)
        n_atoms, n_edges = mg.V.shape[0], mg.E.shape[0]
        atom_dim, bond_dim = mg.V.shape[1], mg.E.shape[1]
        v0 = torch.from_numpy(mg.V).float()
        e0 = torch.from_numpy(mg.E).float()

        with torch.no_grad():
            zero = MolGraph(np.zeros_like(mg.V), np.zeros_like(mg.E), mg.edge_index, mg.rev_edge_index)
            baseline = raw_output(self.model, BatchMolGraph([zero]))[0]
            value = raw_output(self.model, BatchMolGraph([mg]))[0]

        # `steps` copies of the molecule, copy i scaled to a fraction (i + 0.5) / steps of the real features.
        batch = BatchMolGraph([mg] * self.steps)
        fractions = (torch.arange(self.steps, dtype=torch.float32) + 0.5) / self.steps
        v = (fractions[:, None, None] * v0[None]).reshape(-1, atom_dim).requires_grad_(True)
        e = (fractions[:, None, None] * e0[None]).reshape(-1, bond_dim).requires_grad_(True)
        batch.V, batch.E = v, e
        outputs = raw_output(self.model, batch)  # (steps, n_tasks)
        n_tasks = outputs.shape[1]

        edge_from = torch.from_numpy(mg.edge_index[0]).long()
        edge_to = torch.from_numpy(mg.edge_index[1]).long()
        shares = np.zeros((n_tasks, n_atoms))
        for t in range(n_tasks):
            grad_v, grad_e = torch.autograd.grad(outputs[:, t].sum(), [v, e], retain_graph=t < n_tasks - 1, allow_unused=True)
            atom_credit = (grad_v.reshape(self.steps, n_atoms, atom_dim).mean(0) * v0).sum(1)
            if grad_e is not None and n_edges:
                edge_credit = (grad_e.reshape(self.steps, n_edges, bond_dim).mean(0) * e0).sum(1)
                atom_credit = atom_credit.index_add(0, edge_from, edge_credit / 2).index_add(0, edge_to, edge_credit / 2)
            shares[t] = atom_credit.detach().numpy()

        columns = self.columns or [f"output_{i}" for i in range(n_tasks)]
        tasks: Dict[str, TaskExplanation] = {}
        for t, name in enumerate(columns):
            tasks[name] = TaskExplanation(
                baseline=float(baseline[t]),
                value=float(value[t]),
                contributions=[float(x) for x in shares[t]],
                error=float(abs(float(baseline[t]) + shares[t].sum() - float(value[t]))),
            )
        return MoleculeExplanation(smiles=smiles or Chem.MolToSmiles(mol), atoms=[a.GetSymbol() for a in mol.GetAtoms()], tasks=tasks)
