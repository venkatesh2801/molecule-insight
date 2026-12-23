"""Download the curated AqSolDB solubility dataset (9,982 compounds, log10 mol/L).

Source: https://github.com/mcsorkun/AqSolDB (MIT licence), results/data_curated.csv.
Sorkun et al., Scientific Data 6, 143 (2019). Run from the repository root:

    python main/scripts/download_aqsoldb.py
"""
import os

import pandas as pd

URL = "https://raw.githubusercontent.com/mcsorkun/AqSolDB/master/results/data_curated.csv"
OUT = os.path.join("main", "data", "raw", "aqsoldb.csv")


def main():
    df = pd.read_csv(URL)
    df = df.rename(columns={"SMILES": "smiles", "Solubility": "logS"})
    df = df[["smiles", "logS", "InChIKey", "Group"]]
    print(f"AqSolDB rows={len(df)}")
    print(df["logS"].agg(["min", "max", "mean", "std"]).round(3).to_string(), "(log10 mol/L)")
    print("missing %:", (df["logS"].isna().mean() * 100).round(1))
    df.to_csv(OUT, index=False)


if __name__ == "__main__":
    main()
