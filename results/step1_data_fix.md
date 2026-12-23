# Step 1: data fixes and re-evaluation

All numbers: Chemprop 2.3.1, default architecture, 30 epochs, CPU, single random
80/10/10 split (`random_state=42` in `preprocess_data.py`), differing only in the
PyTorch seed. Mean ± sample std over seeds.

## FreeSolv (regression, kcal/mol)

- Test set: 65 molecules. Seeds: 5 (0-4).
- **RMSE 1.68 ± 0.03 kcal/mol.**
- Predict-the-training-mean baseline on the same test set: RMSE 3.45 kcal/mol.
- Old reported value: 0.273 in z-scored units, i.e. roughly 1.05 kcal/mol after
  rescaling by the target std (3.85). That was one seed on Chemprop v1 settings.
  A fresh Chemprop 2.3.1 retrain does not reproduce it; cause not yet isolated
  (framework version is the main suspect).

## Tox21 (12-task classification, ROC-AUC)

- Test set: 783 molecules, evaluated only on measured labels. Seeds: 5 (0-4).
- **Mean AUC over 12 tasks 0.832 ± 0.002** (sd across seeds of the 12-task mean).
- Controlled comparison, same split and framework, 3 seeds:
  - zero-filled training + zero-filled test labels (old pipeline): 0.798 ± 0.001
  - zero-filled training, evaluated on measured labels only: 0.816 ± 0.002
  - masked (NaN-aware) training, evaluated on measured labels only: 0.832 ± 0.002
- So the missing-as-negative bug lowered AUC, it did not inflate it.

Per-task AUC (5 seeds, mean and sd):
```
         task  auc_mean  auc_sd
        NR-AR     0.804   0.010
    NR-AR-LBD     0.946   0.009
       NR-AhR     0.856   0.004
 NR-Aromatase     0.843   0.003
        NR-ER     0.799   0.007
    NR-ER-LBD     0.845   0.007
NR-PPAR-gamma     0.714   0.008
       SR-ARE     0.779   0.003
     SR-ATAD5     0.863   0.007
       SR-HSE     0.778   0.007
       SR-MMP     0.875   0.003
       SR-p53     0.889   0.003
```
