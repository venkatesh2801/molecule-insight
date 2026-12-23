"""Print min/max/mean/std and missing % for every target column.

Run after any change to the data pipeline and compare against what the
property should physically look like:

    python main/scripts/target_stats.py main/data/raw/freesolv.csv
"""
import sys

import pandas as pd


def main(paths):
    for path in paths:
        df = pd.read_csv(path)
        cols = [c for c in df.select_dtypes("number").columns]
        print(f"\n{path}  rows={len(df)}")
        out = df[cols].agg(["min", "max", "mean", "std"]).T.round(3)
        out["missing_%"] = (df[cols].isna().mean() * 100).round(1)
        print(out.to_string())


if __name__ == "__main__":
    main(sys.argv[1:])
