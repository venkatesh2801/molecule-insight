# Atom explanations: do they say something true about the model?

Method: integrated gradients on the model inputs, credit for a bond split between its two atoms (`main/scripts/explain.py`).
Models: the four models the API serves, each trained once on the seed-0 random 80/10/10 split. Molecules: only the held-out test molecules of that split (the molecules the models never saw), with at least 3 atoms. Intervals are 95% bootstrap intervals over molecules; they do not include training variance, because one trained model is checked per dataset (the retrain row uses seeds [1, 2] as well).

| dataset | test molecules (checked / total) | unit of the output |
|---|---|---|
| esol | 113 / 113 | log(mol/L) |
| lipophilicity | 420 / 420 | logD |
| freesolv | 61 / 65 | kcal/mol |
| tox21 | 782 / 783 | log-odds |

## 1. Sum check

The largest gap between (output for the all-zero graph + all atom shares) and the model's output, over all checked molecules, in the output's own unit.

| dataset | output | largest gap | median gap | 95th percentile gap | unit |
|---|---|---|---|---|---|
| esol | measured log solubility in mols per litre | 0.0052 | 0.00064 | 0.0031 | log(mol/L) |
| lipophilicity | exp | 0.0067 | 0.00091 | 0.0029 | logD |
| freesolv | hydration_energy | 0.0600 | 0.00080 | 0.0074 | kcal/mol |
| tox21 | NR-AR | 0.0283 | 0.00202 | 0.0078 | log-odds |
| tox21 | NR-AR-LBD | 0.0284 | 0.00214 | 0.0091 | log-odds |
| tox21 | NR-AhR | 0.0266 | 0.00171 | 0.0082 | log-odds |
| tox21 | NR-Aromatase | 0.0355 | 0.00237 | 0.0098 | log-odds |
| tox21 | NR-ER | 0.0155 | 0.00151 | 0.0057 | log-odds |
| tox21 | NR-ER-LBD | 0.0307 | 0.00202 | 0.0085 | log-odds |
| tox21 | NR-PPAR-gamma | 0.0329 | 0.00242 | 0.0093 | log-odds |
| tox21 | SR-ARE | 0.0325 | 0.00169 | 0.0070 | log-odds |
| tox21 | SR-ATAD5 | 0.0235 | 0.00193 | 0.0088 | log-odds |
| tox21 | SR-HSE | 0.0270 | 0.00192 | 0.0077 | log-odds |
| tox21 | SR-MMP | 0.0334 | 0.00207 | 0.0088 | log-odds |
| tox21 | SR-p53 | 0.0327 | 0.00226 | 0.0100 | log-odds |

## 2. Does the explanation rank atoms like deleting them does?

Spearman correlation inside each molecule between the share of an atom and how much the prediction changes when that atom is deleted from the graph, averaged over molecules. The shuffled column shuffles the shares inside each molecule. The last column compares the size of each atom's share (ignoring sign, because the sign of an untrained network's output is arbitrary) with the sizes from the same architecture with random weights; a low value means the pattern depends on what the model learned and not on the graph alone. Molecules where either side is constant (for example benzene) are left out of the mean.

| dataset | output | molecules | shares vs deletion | shuffled shares vs deletion | sizes of shares vs sizes from an untrained network |
|---|---|---|---|---|---|
| esol | measured log solubility in mols per litre | 113 | 0.69 [0.63, 0.75] | 0.02 [0.01, 0.04] | -0.01 [-0.09, 0.07] |
| lipophilicity | exp | 420 | 0.71 [0.69, 0.72] | -0.00 [-0.00, 0.00] | 0.03 [0.01, 0.05] |
| freesolv | hydration_energy | 61 | 0.53 [0.42, 0.63] | 0.00 [-0.02, 0.02] | 0.17 [0.05, 0.29] |
| tox21 | NR-AR | 781 | 0.77 [0.76, 0.79] | -0.00 [-0.01, 0.00] | 0.08 [0.05, 0.10] |
| tox21 | NR-AR-LBD | 781 | 0.79 [0.78, 0.81] | -0.00 [-0.01, 0.00] | -0.01 [-0.03, 0.02] |
| tox21 | NR-AhR | 781 | 0.79 [0.77, 0.80] | 0.00 [-0.00, 0.01] | -0.22 [-0.24, -0.19] |
| tox21 | NR-Aromatase | 781 | 0.77 [0.75, 0.78] | -0.00 [-0.01, 0.00] | 0.06 [0.04, 0.08] |
| tox21 | NR-ER | 781 | 0.80 [0.78, 0.81] | -0.00 [-0.01, 0.00] | -0.12 [-0.15, -0.10] |
| tox21 | NR-ER-LBD | 781 | 0.79 [0.78, 0.81] | -0.01 [-0.01, -0.00] | -0.01 [-0.04, 0.01] |
| tox21 | NR-PPAR-gamma | 781 | 0.76 [0.75, 0.78] | -0.00 [-0.01, 0.00] | -0.12 [-0.14, -0.09] |
| tox21 | SR-ARE | 781 | 0.78 [0.76, 0.79] | 0.00 [-0.00, 0.01] | -0.18 [-0.20, -0.15] |
| tox21 | SR-ATAD5 | 781 | 0.79 [0.77, 0.81] | 0.00 [-0.00, 0.01] | 0.26 [0.23, 0.28] |
| tox21 | SR-HSE | 781 | 0.78 [0.76, 0.79] | 0.00 [-0.00, 0.01] | 0.18 [0.16, 0.21] |
| tox21 | SR-MMP | 781 | 0.77 [0.76, 0.79] | -0.00 [-0.01, 0.00] | -0.17 [-0.19, -0.14] |
| tox21 | SR-p53 | 781 | 0.78 [0.76, 0.79] | -0.00 [-0.01, 0.00] | -0.10 [-0.12, -0.07] |

## 3. Is the atom the explanation names more important than a typical atom?

For each molecule, the atom with the highest share and the atom with the lowest share are deleted. Columns give the mean change in the prediction (output unit), and how often deleting the highest-share atom lowers the prediction more than deleting an average atom does, and the lowest-share atom raises it more. Chance is 50%.

| dataset | output | delete highest-share atom | delete lowest-share atom | delete a typical atom | highest beats typical | lowest beats typical | unit |
|---|---|---|---|---|---|---|---|
| esol | measured log solubility in mols per litre | -0.17 | +1.24 | +0.62 | 96% | 92% | log(mol/L) |
| lipophilicity | exp | -0.53 | +0.80 | -0.18 | 84% | 100% | logD |
| freesolv | hydration_energy | +0.28 | +1.45 | +0.48 | 67% | 97% | kcal/mol |
| tox21 | NR-AR | -1.54 | +0.22 | -0.55 | 95% | 96% | log-odds |
| tox21 | NR-AR-LBD | -1.96 | +0.32 | -0.70 | 96% | 96% | log-odds |
| tox21 | NR-AhR | -1.45 | +0.39 | -0.49 | 93% | 96% | log-odds |
| tox21 | NR-Aromatase | -1.81 | +0.27 | -0.71 | 93% | 96% | log-odds |
| tox21 | NR-ER | -0.99 | +0.18 | -0.37 | 95% | 95% | log-odds |
| tox21 | NR-ER-LBD | -1.82 | +0.25 | -0.68 | 95% | 95% | log-odds |
| tox21 | NR-PPAR-gamma | -1.74 | +0.21 | -0.67 | 94% | 95% | log-odds |
| tox21 | SR-ARE | -1.44 | +0.14 | -0.60 | 95% | 95% | log-odds |
| tox21 | SR-ATAD5 | -1.73 | +0.29 | -0.65 | 94% | 97% | log-odds |
| tox21 | SR-HSE | -1.63 | +0.27 | -0.61 | 94% | 95% | log-odds |
| tox21 | SR-MMP | -2.03 | +0.37 | -0.80 | 94% | 96% | log-odds |
| tox21 | SR-p53 | -1.89 | +0.22 | -0.76 | 94% | 96% | log-odds |

## 4. Polar atoms against carbon

Mean share of N and O atoms minus mean share of C atoms, for molecules that have both. Expected sign: solubility positive, logD negative, hydration energy negative. The last column is the same check on the network with re-initialised weights.

| dataset | output | molecules | polar minus carbon | expected sign holds | same for re-initialised network |
|---|---|---|---|---|---|
| esol | measured log solubility in mols per litre | 84 | +0.55 log(mol/L) | 99% | 48% |
| lipophilicity | exp | 419 | -0.64 logD | 100% | 50% |
| freesolv | hydration_energy | 37 | -2.66 kcal/mol | 100% | 57% |

## 5. Retrained models (seeds [1, 2], same split)

Spearman correlation inside each molecule between the shares of the served model (seed 0) and the shares of a model trained again with another seed, averaged over molecules and seeds.

| dataset | output | molecules | agreement |
|---|---|---|---|
| esol | measured log solubility in mols per litre | 113 | 0.89 [0.86, 0.92] |
| lipophilicity | exp | 420 | 0.85 [0.84, 0.85] |
| freesolv | hydration_energy | 61 | 0.86 [0.80, 0.91] |
| tox21 | NR-AR | 781 | 0.84 [0.83, 0.85] |
| tox21 | NR-AR-LBD | 781 | 0.85 [0.83, 0.85] |
| tox21 | NR-AhR | 781 | 0.88 [0.87, 0.88] |
| tox21 | NR-Aromatase | 781 | 0.85 [0.84, 0.86] |
| tox21 | NR-ER | 781 | 0.85 [0.84, 0.86] |
| tox21 | NR-ER-LBD | 781 | 0.85 [0.84, 0.86] |
| tox21 | NR-PPAR-gamma | 781 | 0.83 [0.82, 0.84] |
| tox21 | SR-ARE | 781 | 0.85 [0.84, 0.86] |
| tox21 | SR-ATAD5 | 781 | 0.85 [0.84, 0.86] |
| tox21 | SR-HSE | 781 | 0.85 [0.84, 0.86] |
| tox21 | SR-MMP | 781 | 0.84 [0.83, 0.85] |
| tox21 | SR-p53 | 781 | 0.85 [0.84, 0.86] |

## What these checks do not show

- Deleting an atom produces a graph that is not a real molecule, and the neighbours keep the hydrogen counts they had. The removal check measures the model's sensitivity, not chemistry.
- A share says how much the model's output depends on an atom and the bonds around it. It is not a measurement of what the atom does in the real molecule.
- Tox21 has no polar-versus-carbon expectation, so its explanations are held to checks 1 to 3 only.
