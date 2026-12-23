"""Properties the evaluation depends on: disjoint splits, no shared scaffolds, determinism."""
import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.join("main", "scripts"))
from datasets import load_clean, make_split, scaffold_of  # noqa: E402


@pytest.fixture(scope="module")
def df():
    return load_clean("freesolv")


@pytest.mark.parametrize("split", ["random", "scaffold"])
def test_splits_are_disjoint_and_cover_everything(df, split):
    tr, va, te = make_split(df, split, seed=0)
    all_idx = np.concatenate([tr, va, te])
    assert len(all_idx) == len(df) and len(set(all_idx)) == len(df)


def test_scaffold_split_never_shares_a_scaffold_across_parts(df):
    tr, va, te = make_split(df, "scaffold", seed=0)
    sc = lambda idx: {scaffold_of(s) for s in df["smiles"].iloc[idx]}  # noqa: E731
    assert not (sc(tr) & sc(te)) and not (sc(tr) & sc(va)) and not (sc(va) & sc(te))


def test_scaffold_split_is_deterministic_and_random_split_depends_on_seed(df):
    a, b = make_split(df, "scaffold", 0), make_split(df, "scaffold", 3)
    assert all((x == y).all() for x, y in zip(a, b))
    r0, r1 = make_split(df, "random", 0), make_split(df, "random", 1)
    assert not (r0[2] == r1[2]).all()
