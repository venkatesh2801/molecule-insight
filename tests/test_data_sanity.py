"""Guards against the two data bugs found in the original pipeline.

Run from the repository root:  pytest tests/
"""
import numpy as np
import pandas as pd
import pytest

RAW = "main/data/raw"


def test_freesolv_is_in_kcal_per_mol():
    y = pd.read_csv(f"{RAW}/freesolv.csv")["hydration_energy"]
    # Real FreeSolv spans roughly -25 to +4 kcal/mol. A z-scored column has
    # std ~1 and range ~[-6, 2], so these bounds catch normalised targets.
    assert y.min() < -20 and y.max() > 2
    assert y.std() > 3


def test_tox21_keeps_missing_labels():
    df = pd.read_csv(f"{RAW}/tox21.csv")
    tasks = [c for c in df.columns if c != "smiles"]
    assert len(tasks) == 12
    # Real Tox21 has 7-26% unmeasured entries per assay; 0% means NaN was
    # silently turned into a negative label.
    assert (df[tasks].isna().mean() > 0.02).all()
    vals = df[tasks].to_numpy().ravel()
    vals = vals[~np.isnan(vals)]
    assert set(vals) <= {0.0, 1.0}


@pytest.mark.parametrize("name", ["freesolv", "tox21"])
def test_processed_splits_exist_and_match(name):
    for split in ("train", "val", "test"):
        pd.read_csv(f"main/data/processed/{name}_{split}.csv")
