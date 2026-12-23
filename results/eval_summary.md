# Evaluation summary

Chemprop 30 epochs, default architecture, CPU. RF = 500 trees on Morgan r=2, 2048 bits. Mean +/- sample sd over seeds. Random split: the seed changes both the split and the model. Scaffold split: one fixed split, the seed changes the model only.

| Dataset | Metric (unit) | Split | Test n | Model | Result | Seeds |
| --- | --- | --- | --- | --- | --- | --- |
| freesolv | RMSE (kcal/mol) | random | 65 | train_mean | 3.886 +/- 0.544 | 5 |
| freesolv | RMSE (kcal/mol) | random | 65 | rf_morgan | 2.069 +/- 0.677 | 5 |
| freesolv | RMSE (kcal/mol) | random | 65 | chemprop | 1.699 +/- 0.140 | 5 |
| freesolv | RMSE (kcal/mol) | scaffold | 65 | train_mean | 5.561 +/- 0.000 | 5 |
| freesolv | RMSE (kcal/mol) | scaffold | 65 | rf_morgan | 5.338 +/- 0.012 | 5 |
| freesolv | RMSE (kcal/mol) | scaffold | 65 | chemprop | 2.844 +/- 0.121 | 5 |
| esol | RMSE (log(mol/L)) | random | 113 | train_mean | 2.092 +/- 0.122 | 5 |
| esol | RMSE (log(mol/L)) | random | 113 | rf_morgan | 1.136 +/- 0.083 | 5 |
| esol | RMSE (log(mol/L)) | random | 113 | chemprop | 0.718 +/- 0.028 | 5 |
| esol | RMSE (log(mol/L)) | scaffold | 114 | train_mean | 2.292 +/- 0.000 | 5 |
| esol | RMSE (log(mol/L)) | scaffold | 114 | rf_morgan | 1.813 +/- 0.002 | 5 |
| esol | RMSE (log(mol/L)) | scaffold | 114 | chemprop | 1.018 +/- 0.015 | 5 |
| lipophilicity | RMSE (logD (unitless)) | random | 420 | train_mean | 1.214 +/- 0.071 | 5 |
| lipophilicity | RMSE (logD (unitless)) | random | 420 | rf_morgan | 0.829 +/- 0.053 | 5 |
| lipophilicity | RMSE (logD (unitless)) | random | 420 | chemprop | 0.634 +/- 0.038 | 5 |
| lipophilicity | RMSE (logD (unitless)) | scaffold | 420 | train_mean | 1.167 +/- 0.000 | 5 |
| lipophilicity | RMSE (logD (unitless)) | scaffold | 420 | rf_morgan | 0.924 +/- 0.001 | 5 |
| lipophilicity | RMSE (logD (unitless)) | scaffold | 420 | chemprop | 0.692 +/- 0.005 | 5 |
| tox21 | AUC (ROC-AUC, mean over 12 tasks) | random | 783 | rf_morgan | 0.807 +/- 0.017 | 5 |
| tox21 | AUC (ROC-AUC, mean over 12 tasks) | random | 783 | chemprop | 0.801 +/- 0.009 | 5 |
| tox21 | AUC (ROC-AUC, mean over 12 tasks) | scaffold | 783 | rf_morgan | 0.728 +/- 0.002 | 5 |
| tox21 | AUC (ROC-AUC, mean over 12 tasks) | scaffold | 783 | chemprop | 0.715 +/- 0.003 | 5 |
