"""Atom explanations: the contract of /api/explain, and what the numbers must satisfy.

The API-level tests need no models. The model tests are skipped when Chemprop or the trained model files are
absent (CI has neither); `python main/scripts/train_api_models.py` creates the files."""
import importlib.util
import os
import sys

import pytest

sys.path.insert(0, "main")
sys.path.insert(0, os.path.join("main", "scripts"))
import app as app_module  # noqa: E402
from predict_esol_logp import MODEL_PATHS  # noqa: E402

needs_models = pytest.mark.skipif(
    importlib.util.find_spec("chemprop") is None or not all(os.path.exists(p) for p in MODEL_PATHS.values()),
    reason="chemprop or trained model files not present",
)


@pytest.fixture()
def client():
    app_module.app.config["TESTING"] = True
    return app_module.app.test_client()


# ---- the HTTP contract, with the explainer replaced -------------------------------------------------------------


@pytest.mark.parametrize("body", [{}, {"smiles": ""}, {"smiles": "   "}, {"smiles": ["CCO"]}, {"smiles": 5}])
def test_explain_wants_exactly_one_smiles_string(client, monkeypatch, body):
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: {})
    monkeypatch.setattr(app_module, "MODEL_EXPLAINER", lambda s: {"never": "called"})
    resp = client.post("/api/explain", json=body)
    assert resp.status_code == 400
    assert resp.get_json()["error"] == "invalid_request"


def test_explain_returns_503_when_models_are_missing(client, monkeypatch):
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", None)
    monkeypatch.setattr(app_module, "MODEL_EXPLAINER", None)
    monkeypatch.setattr(app_module, "MODEL_LOAD_ERROR", "ImportError: no chemprop")
    resp = client.post("/api/explain", json={"smiles": "CCO"})
    assert resp.status_code == 503
    body = resp.get_json()
    assert body["error"] == "model_unavailable"
    assert "contributions" not in str(body)  # no invented numbers


def test_explain_reports_an_unreadable_smiles_as_a_client_error(client, monkeypatch):
    def refuse(_smiles):
        raise ValueError("Cannot read SMILES: 'xx'")

    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: {})
    monkeypatch.setattr(app_module, "MODEL_EXPLAINER", refuse)
    resp = client.post("/api/explain", json={"smiles": "xx"})
    assert resp.status_code == 400
    assert resp.get_json()["error"] == "invalid_smiles"


def test_explain_passes_on_the_code_of_a_refusal(client, monkeypatch):
    class Refused(ValueError):
        code = "molecule_too_large"

    def refuse(_smiles):
        raise Refused("The molecule has 160 atoms; explanations are limited to 150.")

    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: {})
    monkeypatch.setattr(app_module, "MODEL_EXPLAINER", refuse)
    resp = client.post("/api/explain", json={"smiles": "C" * 160})
    assert resp.status_code == 400
    assert resp.get_json()["error"] == "molecule_too_large"


def test_explain_reports_a_crash_as_a_server_error(client, monkeypatch):
    def boom(_smiles):
        raise RuntimeError("out of memory")

    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: {})
    monkeypatch.setattr(app_module, "MODEL_EXPLAINER", boom)
    resp = client.post("/api/explain", json={"smiles": "CCO"})
    assert resp.status_code == 500
    assert resp.get_json()["error"] == "explanation_failed"
    assert "out of memory" in resp.get_json()["detail"]


def test_explain_passes_the_trimmed_smiles_through(client, monkeypatch):
    seen = []
    monkeypatch.setattr(app_module, "MODEL_PREDICTOR", lambda s: {})
    monkeypatch.setattr(app_module, "MODEL_EXPLAINER", lambda s: seen.append(s) or {"smiles": s})
    resp = client.post("/api/explain", json={"smiles": "  CCO "})
    assert resp.status_code == 200
    assert seen == ["CCO"]


# ---- the numbers, with the real models ---------------------------------------------------------------------------


@pytest.fixture(scope="module")
def explained():
    from predict_esol_logp import explain

    return explain


SMILES = ["CCO", "c1ccccc1", "CC(C)(c1ccc(O)cc1)c1ccc(O)cc1", "OC[C@H]1OC(O)[C@H](O)[C@@H]1O", "[Na+].[Cl-]", "O"]


def all_outputs(result):
    for name, entry in result["outputs"].items():
        if name == "toxicity":
            for assay, sub in entry.items():
                yield f"toxicity/{assay}", sub
        else:
            yield name, entry


@needs_models
@pytest.mark.parametrize("smiles", SMILES)
def test_contributions_add_up_to_the_prediction(explained, smiles):
    result = explained(smiles)
    n = len(result["atoms"])
    for name, entry in all_outputs(result):
        assert len(entry["contributions"]) == n, name
        gap = abs(entry["baseline"] + sum(entry["contributions"]) - entry["value"])
        scale = max(abs(entry["value"] - entry["baseline"]), 1.0)
        # integration with 64 steps: well under 1% of the movement, and under 0.1 of any unit used here
        assert gap < 0.01 * scale + n * 1e-4, f"{name}: gap {gap:.4f}"
        assert entry["error"] <= gap + 1e-3  # the reported error is not smaller than the real one


@needs_models
def test_values_are_the_same_numbers_predict_returns(explained):
    from predict_esol_logp import predict

    smiles = "CC(C)(c1ccc(O)cc1)c1ccc(O)cc1"
    result, plain = explained(smiles), predict([smiles])[smiles]
    assert result["outputs"]["solubility"]["value"] == pytest.approx(plain["solubility"], abs=1e-3)
    assert result["outputs"]["logP"]["value"] == pytest.approx(plain["logP"], abs=1e-3)
    assert result["outputs"]["hydration_energy"]["value"] == pytest.approx(plain["hydration_energy"], abs=1e-3)
    for assay, sub in result["outputs"]["toxicity"].items():
        assert sub["probability"] == pytest.approx(plain["toxicity"][assay]["probability"], abs=1e-3)
    assert set(result["outputs"]["toxicity"]) == set(plain["toxicity"])


@needs_models
def test_atoms_follow_the_smiles_order(explained):
    assert explained("OCC")["atoms"] == ["O", "C", "C"]
    assert explained("c1ccccc1Cl")["atoms"] == ["C"] * 6 + ["Cl"]


@needs_models
def test_symmetric_atoms_get_equal_shares(explained):
    result = explained("c1ccccc1")
    for name, entry in all_outputs(result):
        assert max(entry["contributions"]) - min(entry["contributions"]) < 2e-4, name


@needs_models
def test_renumbering_the_atoms_moves_the_shares_with_them():
    from model_bank import LoadedModel
    from rdkit import Chem

    from explain import AtomExplainer

    explainer = AtomExplainer(LoadedModel(MODEL_PATHS["logP"]))
    mol = Chem.MolFromSmiles("CC(C)(c1ccc(O)cc1)c1ccc(O)cc1")
    permutation = list(reversed(range(mol.GetNumAtoms())))
    before = next(iter(explainer.explain_mol(mol).tasks.values())).contributions
    after = next(iter(explainer.explain_mol(Chem.RenumberAtoms(mol, permutation)).tasks.values())).contributions
    assert after == pytest.approx([before[i] for i in permutation], abs=1e-5)


@needs_models
def test_unreadable_and_oversized_molecules_are_refused(explained):
    with pytest.raises(ValueError) as unreadable:
        explained("not a molecule")
    assert unreadable.value.code == "invalid_smiles"
    with pytest.raises(ValueError) as oversized:
        explained("C" * 200)
    assert oversized.value.code == "molecule_too_large"


@needs_models
def test_the_endpoint_serves_the_same_thing(client):
    resp = client.post("/api/explain", json={"smiles": "CCO"})
    if app_module.MODEL_EXPLAINER is None:
        pytest.skip("the app could not load the models in this environment")
    assert resp.status_code == 200
    body = resp.get_json()
    assert body["smiles"] == "CCO" and body["atoms"] == ["C", "C", "O"]
    assert set(body["outputs"]) == {"solubility", "logP", "hydration_energy", "toxicity"}
    assert len(body["outputs"]["toxicity"]) == 12


# ---- the building blocks of the checks (need Chemprop, not the trained models) ------------------------------------

needs_chemprop = pytest.mark.skipif(importlib.util.find_spec("chemprop") is None, reason="chemprop not installed")


@needs_chemprop
def test_deleting_an_atom_removes_its_bonds_and_keeps_the_pairing():
    import numpy as np
    from chemprop import featurizers
    from rdkit import Chem

    from explain import subgraph

    graph = featurizers.SimpleMoleculeMolGraphFeaturizer()(Chem.MolFromSmiles("CCO"))
    end = subgraph(graph, np.array([False, True, True]))  # C-C-O without the first carbon: one bond left
    assert end.V.shape[0] == 2 and end.E.shape[0] == 2  # a bond is stored once per direction
    assert end.edge_index.max() == 1 and end.edge_index.min() == 0
    assert list(end.rev_edge_index) == [1, 0]
    middle = subgraph(graph, np.array([True, False, True]))  # removing the middle atom leaves two lone atoms
    assert middle.V.shape[0] == 2 and middle.E.shape[0] == 0


@needs_chemprop
def test_spearman_is_undefined_for_constant_rankings_and_exact_for_monotone_ones():
    import numpy as np

    from explain_eval import spearman

    assert np.isnan(spearman(np.array([1.0, 1.0, 1.0]), np.array([1.0, 2.0, 3.0])))
    assert np.isnan(spearman(np.array([1.0, 2.0]), np.array([1.0, 2.0])))  # fewer than 3 atoms
    assert spearman(np.array([0.1, 0.5, 0.9, 2.0]), np.array([3.0, 4.0, 10.0, 11.0])) == pytest.approx(1.0)
    assert spearman(np.array([1.0, 2.0, 3.0]), np.array([3.0, 2.0, 1.0])) == pytest.approx(-1.0)
