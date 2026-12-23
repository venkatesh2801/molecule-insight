"""End-to-end check of the real predictor. Skipped when model files are absent
(they are git-ignored; build them with main/scripts/train_api_models.py) or when
Chemprop is not installed (CI installs only the lightweight test dependencies)."""
import importlib.util
import os
import sys

import pytest

sys.path.insert(0, os.path.join("main", "scripts"))
from predict_esol_logp import MODEL_PATHS, predict  # noqa: E402

pytestmark = pytest.mark.skipif(
    importlib.util.find_spec("chemprop") is None
    or not all(os.path.exists(p) for p in MODEL_PATHS.values()),
    reason="chemprop or trained model files not present",
)


def test_ethanol_and_benzene_are_physically_plausible():
    out = predict(["CCO", "c1ccccc1", "not_a_smiles"])
    assert set(out) == {"CCO", "c1ccccc1"}  # invalid SMILES is dropped, rows stay aligned
    eth, ben = out["CCO"], out["c1ccccc1"]
    # ethanol: very soluble, hydration free energy about -5 kcal/mol (not a z-score)
    assert -2 < eth["solubility"] < 1.5
    assert -9 < eth["hydration_energy"] < -1
    # benzene is less soluble than ethanol
    assert ben["solubility"] < eth["solubility"]
    assert set(eth["toxicity"]) >= {"NR-AR", "SR-MMP"}
