import HighlightChecks from "../components/audit/HighlightChecks";
import audit from "../data/audit.json";
import explain from "../data/explain.json";
import { cell, crossCell, fmt, pm, verdict } from "../lib/evaluation";
import { formatSigned, toxicity as toxReference } from "../lib/properties";

const REPO = "https://github.com/venkatesh2801/molecule-insight";
const pr = (n) => <a href={`${REPO}/pull/${n}`}>PR&nbsp;#{n}</a>;
const pct = (value) => `${Math.round(100 * value)}%`;
const count = (n) => n.toLocaleString("en-US");

export default function AuditPage() {
  const { overlap } = audit;
  const hl = explain.checks;
  const weakestAssay = toxReference.assays.reduce((worst, assay) => (assay.auc_mean < worst.auc_mean ? assay : worst));
  const toxScaffoldLoss = verdict("tox21", "scaffold") === "loss";
  const toxChem = cell("tox21", "scaffold", "chemprop");
  const toxRf = cell("tox21", "scaffold", "rf_morgan");
  const honest = { chemprop: crossCell("external", "chemprop"), forest: crossCell("external", "rf_morgan") };
  const leaky = { chemprop: crossCell("leaky", "chemprop"), forest: crossCell("leaky", "rf_morgan") };
  const shuffled = ["solubility", "logP", "hydration_energy", "toxicity"].map((key) => hl[key].rho_removal_shuffled.mean);

  return (
    <div className="page audit">
      <header className="page-head">
        <h1>What the audit found</h1>
        <p className="lede">What was fixed, how the atom colours were tested, and what is still open.</p>
      </header>

      <div className="blocks">
        <section className="block" aria-labelledby="fixed-title">
          <div className="block-head">
            <h2 id="fixed-title">Fixed</h2>
          </div>
          <div className="block-body">
            <ul className="fixes">
              <li className="fix">
                <h3>FreeSolv was in z-scores, not kcal/mol</h3>
                <p>
                  The targets were normalised and never converted back. The file ran from &minus;5.7 to 1.9, real hydration energies from &minus;25.5 to 3.4 kcal/mol. The reported RMSE of 0.273 was in z-scores, about 1.05
                  kcal/mol.
                </p>
                <p className="fix-ref">{pr(1)} loads the original MoleculeNet file and adds a test that fails if the spread looks normalised.</p>
              </li>
              <li className="fix">
                <h3>Untested compounds were counted as safe</h3>
                <p>
                  Not every compound is tested in every assay, and the script filled the gaps with 0, meaning inactive. That lowered the AUC instead of inflating it: on one split 0.798 as first scored, 0.816 on measured
                  labels only, 0.832 with the gaps masked in training. Over five random splits it is 0.801 &plusmn; 0.009, the figure on the Results page.
                </p>
                <p className="fix-ref">{pr(1)} keeps missing labels blank and masks them out of the loss and the score.</p>
              </li>
              <li className="fix">
                <h3>The API made up its answers</h3>
                <p>When the models failed to load, the server counted the characters of the input and returned those counts as predictions. The React page had a second copy of the same idea.</p>
                <p className="fix-ref">
                  {pr(2)} deletes both. A missing model returns HTTP 503 with the reason, a crash returns 500, and <code>/health</code> tells the truth.
                </p>
              </li>
              <li className="fix">
                <h3>The benchmark overlapped the training data</h3>
                <p>
                  {overlap.esol_in_aqsoldb === overlap.esol ? `All ${count(overlap.esol)}` : `${count(overlap.esol_in_aqsoldb)} of ${count(overlap.esol)}`} ESOL molecules are also in AqSolDB ({count(overlap.aqsoldb)} rows,{" "}
                  {count(overlap.aqsoldb_rows_matching_esol)} of them ESOL molecules). Left in, the models score {pm(leaky.chemprop, 2)} (Chemprop) and {pm(leaky.forest, 2)} (forest) instead of{" "}
                  {pm(honest.chemprop, 2)} and {pm(honest.forest, 2)} log10 mol/L, because a model can memorise what it is tested on.
                </p>
                <p className="fix-ref">{pr(4)} removes the shared molecules from training before the test.</p>
              </li>
            </ul>
          </div>
        </section>

        <section className="block" id="highlights" aria-labelledby="hl-title">
          <div className="block-head">
            <h2 id="hl-title">Atom colours</h2>
          </div>
          <div className="block-body">
            <p className="block-plain">Nobody can measure which atoms a network really uses, so the colours were held to checks that can fail, on molecules the models never saw.</p>
            <HighlightChecks />
            <ul className="findings">
              <li>
                <strong>They add up.</strong> Atom shares plus the answer for an empty molecule give back the prediction. The largest gap is {fmt(hl.solubility.sum_error.max, 3)} log mol/L, {fmt(hl.logP.sum_error.max, 3)}{" "}
                logD, {fmt(hl.hydration_energy.sum_error.max, 2)} kcal/mol and {fmt(hl.toxicity.sum_error.max, 3)} log-odds.
              </li>
              <li>
                <strong>They rank atoms like deleting them does</strong>, and shuffling the colours drops the agreement to {formatSigned(Math.min(...shuffled), 2)} to {formatSigned(Math.max(...shuffled), 2)}. Other
                seeds highlight the same atoms (diamonds).
              </li>
              <li>
                <strong>The top atom matters.</strong> Deleting it moves the prediction more than a typical atom does in {pct(hl.solubility.top_atom_beats_typical.mean)}, {pct(hl.logP.top_atom_beats_typical.mean)} and{" "}
                {pct(hl.hydration_energy.top_atom_beats_typical.mean)} of molecules, and {pct(hl.toxicity.top_atom_beats_typical.low)} to {pct(hl.toxicity.top_atom_beats_typical.high)} for toxicity. Chance is 50%.
              </li>
              <li>
                <strong>They come from training.</strong> Polar atoms are credited in the textbook direction in {pct(hl.solubility.polar_expected_sign.mean)}, {pct(hl.logP.polar_expected_sign.mean)} and{" "}
                {pct(hl.hydration_energy.polar_expected_sign.mean)} of molecules. An untrained network gets {pct(hl.solubility.polar_expected_sign_reinit.mean)}, {pct(hl.logP.polar_expected_sign_reinit.mean)} and{" "}
                {pct(hl.hydration_energy.polar_expected_sign_reinit.mean)}.
              </li>
            </ul>
            <p className="block-caution">
              What this does not show: deleting an atom leaves a graph that is not a real molecule, so the checks test the models, not the chemistry. An untrained network&rsquo;s colours still match the trained ones
              weakly in size ({formatSigned(hl.solubility.rho_reinit_abs.mean, 2)}, {formatSigned(hl.logP.rho_reinit_abs.mean, 2)}, {formatSigned(hl.hydration_energy.rho_reinit_abs.mean, 2)}; toxicity{" "}
              {formatSigned(hl.toxicity.rho_reinit_abs.low, 2)} to {formatSigned(hl.toxicity.rho_reinit_abs.high, 2)}). And the colours stay faithful when the model is wrong: the weakest assay,{" "}
              {weakestAssay.label.toLowerCase()}, has an AUC of {weakestAssay.auc_mean.toFixed(2)}. Full numbers: <code>results/explain_faithfulness.md</code>.
            </p>
          </div>
        </section>

        <section className="block block-last" aria-labelledby="open-title">
          <div className="block-head">
            <h2 id="open-title">Still open</h2>
          </div>
          <div className="block-body">
            <dl className="method open">
              <div>
                <dt>The old FreeSolv figure</dt>
                <dd>About 1.05 kcal/mol, one seed on Chemprop v1. Five random splits on 2.3.1 give 1.70 &plusmn; 0.14. The framework version and the seed count both differ, so the cause was not isolated.</dd>
              </div>
              <div>
                <dt>No tuning</dt>
                <dd>Every model uses default settings. A hyperparameter search could move Chemprop&rsquo;s numbers, and the forest&rsquo;s.</dd>
              </div>
              <div>
                <dt>Uncertainty</dt>
                <dd>The ensemble spread is a weak error signal and not calibrated, so the app draws no error bar from it. See Results.</dd>
              </div>
              <div>
                <dt>Unusual molecules</dt>
                <dd>The checks use held-out molecules from the same four datasets. Very small, charged or metal-containing molecules were not tested separately, and the models are less accurate there.</dd>
              </div>
              {toxScaffoldLoss && (
                <div>
                  <dt>Tox21 on new scaffolds</dt>
                  <dd>
                    The forest scores a higher AUC than Chemprop, {fmt(toxRf.mean, 3)} against {fmt(toxChem.mean, 3)}. Why was not investigated.
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}
