# AqSolDB -> ESOL (RMSE, log10 mol/L)

ESOL molecules also present in AqSolDB: 1128 of 1128. Test set = all of ESOL. Mean +/- sample sd over seeds; the seed changes the model init and the 90/10 train/val split.

| Setting | Model | n train | n test | RMSE | Seeds |
| --- | --- | --- | --- | --- | --- |
| train AqSolDB (overlap removed) -> ESOL | train_mean | 8764 | 1128 | 2.104 +/- 0.001 | 5 |
| train AqSolDB (overlap removed) -> ESOL | rf_morgan | 8764 | 1128 | 1.273 +/- 0.011 | 5 |
| train AqSolDB (overlap removed) -> ESOL | chemprop | 8764 | 1128 | 0.666 +/- 0.023 | 5 |
| train AqSolDB (overlap kept) -> ESOL | train_mean | 9980 | 1128 | 2.102 +/- 0.001 | 3 |
| train AqSolDB (overlap kept) -> ESOL | rf_morgan | 9980 | 1128 | 0.628 +/- 0.038 | 3 |
| train AqSolDB (overlap kept) -> ESOL | chemprop | 9980 | 1128 | 0.534 +/- 0.012 | 3 |

Within-ESOL reference (results/eval_results.csv, 113-114 test molecules):

| Setting | Model | RMSE | Seeds |
| --- | --- | --- | --- |
| train ESOL, random split -> ESOL | train_mean | 2.092 +/- 0.122 | 5 |
| train ESOL, random split -> ESOL | rf_morgan | 1.136 +/- 0.083 | 5 |
| train ESOL, random split -> ESOL | chemprop | 0.718 +/- 0.028 | 5 |
| train ESOL, scaffold split -> ESOL | train_mean | 2.292 +/- 0.000 | 5 |
| train ESOL, scaffold split -> ESOL | rf_morgan | 1.813 +/- 0.002 | 5 |
| train ESOL, scaffold split -> ESOL | chemprop | 1.018 +/- 0.015 | 5 |
