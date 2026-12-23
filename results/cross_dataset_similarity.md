# ESOL test molecules vs the AqSolDB training set (overlap removed)

Chemprop predictions from 5 seeds; squared error averaged over seeds per molecule. Similarity = max Tanimoto (Morgan r=2, 2048 bits) to any training molecule.

Median max-similarity: 0.58. Share of ESOL with max-similarity >= 0.8: 9.8%.

| Max similarity to training | ESOL molecules | RMSE (log10 mol/L) |
| --- | --- | --- |
| <0.4 | 134 | 0.934 |
| 0.4-0.6 | 461 | 0.652 |
| 0.6-0.8 | 423 | 0.566 |
| >=0.8 | 110 | 0.686 |
| all | 1128 | 0.666 |
