"""The in-memory models must give the same answers as the Chemprop command line, for any batch size.
Skipped when Chemprop or the trained model files are absent (CI has neither)."""
import importlib.util
import os
import subprocess
import sys
import tempfile

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, os.path.join("main", "scripts"))
from predict_esol_logp import MODEL_PATHS  # noqa: E402

pytestmark = pytest.mark.skipif(
    importlib.util.find_spec("chemprop") is None
    or not all(os.path.exists(p) for p in MODEL_PATHS.values()),
    reason="chemprop or trained model files not present",
)

CHEMPROP_CMD = [sys.executable, "-c", "from chemprop.cli.main import main; main()"]


@pytest.fixture(scope="module")
def solubility_model():
    from model_bank import LoadedModel

    return LoadedModel(MODEL_PATHS["solubility"])


@pytest.mark.parametrize("n", [1, 2, 64, 65, 129])
def test_every_molecule_gets_an_answer(solubility_model, n):
    # Chemprop's data loader drops a final batch of one molecule unless told otherwise. With a batch
    # size of 64 that loses the answer for 1, 65 and 129 molecules, so these sizes are the test.
    out = solubility_model.predict(["CCO"] * n)
    assert out.shape == (n, 1)
    assert np.isfinite(out).all()


def test_identical_molecules_get_identical_answers(solubility_model):
    out = solubility_model.predict(["CCO", "c1ccccc1", "CCO"])
    assert out[0, 0] == pytest.approx(out[2, 0], abs=1e-6)
    assert out[0, 0] != pytest.approx(out[1, 0], abs=1e-3)


@pytest.mark.skipif(os.environ.get("RUN_SLOW_TESTS") != "1", reason="starts Chemprop four times (~20 s); set RUN_SLOW_TESTS=1")
def test_matches_the_command_line():
    from predict_esol_logp import predict

    smiles = ["CCO", "c1ccccc1", "CC(=O)Oc1ccccc1C(=O)O"]
    fast = predict(smiles)
    with tempfile.TemporaryDirectory() as tmp:
        csv = os.path.join(tmp, "in.csv")
        pd.DataFrame({"smiles": smiles}).to_csv(csv, index=False)
        for name, path in MODEL_PATHS.items():
            out = os.path.join(tmp, f"{name}.csv")
            subprocess.run(
                [*CHEMPROP_CMD, "predict", "--test-path", csv, "--model-paths", path, "--output", out, "--num-workers", "0"],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            slow = pd.read_csv(out)
            for i, smi in enumerate(smiles):
                if name == "toxicity":
                    for col in slow.columns[1:]:
                        assert fast[smi]["toxicity"][col]["probability"] == pytest.approx(slow.iloc[i][col], abs=1e-4)
                else:
                    assert fast[smi][name] == pytest.approx(slow.iloc[i, 1], abs=1e-4)
