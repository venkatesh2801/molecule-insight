import os
import sys

sys.path.insert(0, os.path.join("main", "scripts"))
from cross_dataset import connectivity_key  # noqa: E402


def test_connectivity_key_ignores_stereochemistry():
    assert connectivity_key("C[C@H](O)CC") == connectivity_key("C[C@@H](O)CC") == connectivity_key("CC(O)CC")


def test_connectivity_key_distinguishes_different_molecules():
    assert connectivity_key("CCO") != connectivity_key("CCCO")
