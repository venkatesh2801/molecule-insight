# Does ensemble spread or distance to the training set predict error?

Regression sets only. 5 Chemprop models per row (30 epochs, untuned). The table reports the ensemble-mean prediction. RMSE units: FreeSolv kcal/mol, ESOL log10 mol/L, Lipophilicity logD. rho = Spearman correlation between the score and the absolute error of the ensemble mean (95% bootstrap CI for the ensemble sd). 'Flagged' = the 20% of test molecules with the highest ensemble sd, or the lowest max-Tanimoto similarity to the training set.

| Setting | Dataset | n test | Single-model RMSE | Ensemble RMSE | rho (sd) [95% CI] | rho (1 - similarity) | 1.96 sd coverage | RMSE flagged by sd / rest | RMSE flagged by similarity / rest |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| random (split 0) | freesolv | 65 | 1.611 | 1.597 | 0.02 [-0.24, 0.28] | 0.20 | 22% | 1.66 / 1.58 | 2.01 / 1.45 |
| scaffold | freesolv | 65 | 2.844 | 2.752 | 0.02 [-0.21, 0.27] | 0.31 | 46% | 3.37 / 2.58 | 3.86 / 2.40 |
| random (split 0) | esol | 113 | 0.672 | 0.662 | 0.21 [0.01, 0.39] | 0.07 | 20% | 0.82 / 0.62 | 0.80 / 0.62 |
| scaffold | esol | 114 | 1.018 | 1.006 | 0.05 [-0.14, 0.24] | 0.22 | 27% | 1.32 / 0.91 | 1.10 / 0.98 |
| random (split 0) | lipophilicity | 420 | 0.648 | 0.640 | 0.13 [0.03, 0.22] | 0.27 | 26% | 0.92 / 0.55 | 0.86 / 0.57 |
| scaffold | lipophilicity | 420 | 0.692 | 0.685 | 0.10 [0.00, 0.19] | 0.13 | 26% | 0.97 / 0.59 | 0.96 / 0.60 |
| AqSolDB -> ESOL | esol | 1128 | 0.666 | 0.647 | 0.19 [0.13, 0.24] | 0.13 | 40% | 0.83 / 0.59 | 0.86 / 0.58 |
