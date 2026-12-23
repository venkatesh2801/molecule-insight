import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";
import FreeSolvMorph from "../components/audit/FreeSolvMorph";
import ToxMatrix from "../components/audit/ToxMatrix";
import FakeVsReal from "../components/audit/FakeVsReal";
import Waffle from "../components/audit/Waffle";
import HighlightChecks from "../components/audit/HighlightChecks";
import Switch from "../components/Switch";
import audit from "../data/audit.json";
import explain from "../data/explain.json";
import { cell, fmt, verdict } from "../lib/evaluation";
import { formatSigned, toxicity as toxReference } from "../lib/properties";

const REPO = "https://github.com/venkatesh2801/p2pl";
const pr = (n) => (
  <a href={`${REPO}/pull/${n}`}>PR&nbsp;#{n}</a>
);

// A whole number that glides to its new value instead of jumping.
function RowCount({ value }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);

  useEffect(() => {
    if (reduce) {
      from.current = value;
      setShown(value);
      return undefined;
    }
    const controls = animate(from.current, value, {
      duration: 0.9,
      ease: [0.45, 0, 0.2, 1],
      onUpdate: (v) => {
        from.current = v;
        setShown(Math.round(v));
      }
    });
    return () => controls.stop();
  }, [value, reduce]);

  return <span className="num">{shown.toLocaleString("en-US")}</span>;
}

const pct = (value) => `${Math.round(100 * value)}%`;

export default function AuditPage() {
  const { overlap } = audit;
  const hl = explain.checks;
  const weakestAssay = toxReference.assays.reduce((worst, assay) => (assay.auc_mean < worst.auc_mean ? assay : worst));
  const kept = overlap.aqsoldb - overlap.aqsoldb_rows_matching_esol;
  const [removed, setRemoved] = useState(false);
  const toxScaffoldLoss = verdict("tox21", "scaffold") === "loss";
  const toxChem = cell("tox21", "scaffold", "chemprop");
  const toxRf = cell("tox21", "scaffold", "rf_morgan");

  return (
    <div className="page audit">
      <header className="results-head">
        <h1>What was wrong with the first version, and the evidence.</h1>
        <p className="prose lede">
          The original project looked fine: a clean interface, plausible numbers, a good-looking score. Auditing it turned up four problems. Each one is shown here with
          the data behind it, linked to the pull request that fixed it. A fifth section tests the atom highlights that were added later, and the page ends with what is still unresolved.
        </p>
      </header>

      <div className="blocks">
        <section className="block" aria-labelledby="fs-title">
          <div className="block-head">
            <h2 id="fs-title">FreeSolv was in z-scores, not kcal/mol</h2>
            <p className="block-plain">
              The loader normalised the targets and the transformer that undoes it was thrown away. The file labelled as hydration energy in kcal/mol held numbers with a standard deviation of 1.
            </p>
            <p className="block-plain block-fixed">Fixed in {pr(1)}: data now comes from the original MoleculeNet files, with a test that fails if the spread looks normalised.</p>
          </div>
          <div className="block-body">
            <FreeSolvMorph />
            <ul className="findings">
              <li>The CSV ranged from &minus;5.7 to 1.9. Real hydration energies run from &minus;25.5 to 3.4 kcal/mol.</li>
              <li>The old run reported an RMSE of 0.273, in z-scores. Multiplied back by the target spread of 3.85 that is about 1.05 kcal/mol, a figure that retraining with Chemprop 2.3.1 did not reproduce (see the end of this page).</li>
            </ul>
          </div>
        </section>

        <section className="block" aria-labelledby="tox-title">
          <div className="block-head">
            <h2 id="tox-title">Untested compounds were counted as safe</h2>
            <p className="block-plain">
              Tox21 does not test every compound in every assay. The original script filled those gaps with 0, which means inactive, and trained and scored on them as if they were measurements.
            </p>
            <p className="block-plain block-fixed">Fixed in {pr(1)}: missing labels stay blank and are masked out of the loss and the score.</p>
          </div>
          <div className="block-body">
            <ToxMatrix />
            <ul className="findings">
              <li>
                The brief assumed this bug had inflated the score. Measured on one split (seed 42, three seeds), it lowered it: mean AUC 0.798 as the old pipeline scored itself, 0.816 when scored on measured labels only, 0.832 when trained with the gaps masked.
              </li>
              <li>The 0.832 is that single split. Across five random splits the same model scores 0.801 &plusmn; 0.009, which is the number the Results page uses.</li>
            </ul>
          </div>
        </section>

        <section className="block" aria-labelledby="api-title">
          <div className="block-head">
            <h2 id="api-title">The API made up its answers</h2>
            <p className="block-plain">
              If the models failed to load, the server quietly switched to a fallback that counted characters in the text and returned those counts as predictions. The React page had a second copy of the same idea.
            </p>
            <p className="block-plain block-fixed">
              Fixed in {pr(2)}: the fallback is deleted. A missing model now returns HTTP 503 with the reason, a crash returns 500, and <code>/health</code> reports the truth.
            </p>
          </div>
          <div className="block-body">
            <FakeVsReal />
            <p className="fv-json-title">What the API returns now when a model is missing</p>
            <pre className="fv-json">
              <code>{`HTTP 503
{"error": "model_unavailable", "detail": "Model checkpoints not found for: toxicity"}`}</code>
            </pre>
          </div>
        </section>

        <section className="block" aria-labelledby="leak-title">
          <div className="block-head">
            <h2 id="leak-title">The benchmark overlapped the training data</h2>
            <p className="block-plain">
              The plan was to train on AqSolDB and test on ESOL. Matching structures on their InChIKey connectivity showed that every ESOL molecule is already in AqSolDB.
            </p>
            <p className="block-plain block-fixed">
              Handled in {pr(4)}: the shared molecules are removed from training before the test. The Results page shows how much the overlap would have flattered each model.
            </p>
          </div>
          <div className="block-body">
            <div className="matrix-controls">
              <Switch checked={removed} onChange={setRemoved}>
                Remove the shared molecules before training
              </Switch>
              <p className="matrix-total">
                <RowCount value={removed ? kept : overlap.aqsoldb} /> rows to train on
              </p>
            </div>
            <Waffle total={overlap.aqsoldb} highlighted={overlap.aqsoldb_rows_matching_esol} removed={removed} />
            <ul className="strip-legend waffle-legend">
              <li>
                <span className={`swatch ${removed ? "swatch-ghost" : "swatch-dark"}`} aria-hidden="true" />
                {removed
                  ? `${overlap.aqsoldb_rows_matching_esol.toLocaleString("en-US")} rows removed from training`
                  : `${overlap.aqsoldb_rows_matching_esol.toLocaleString("en-US")} AqSolDB rows are the same molecule as one of the ${overlap.esol.toLocaleString("en-US")} in ESOL`}
              </li>
              <li>
                <span className="swatch swatch-light" aria-hidden="true" />
                {kept.toLocaleString("en-US")} other rows
              </li>
            </ul>
            <ul className="findings">
              <li>
                {overlap.esol_in_aqsoldb.toLocaleString("en-US")} of {overlap.esol.toLocaleString("en-US")} ESOL molecules (100%) appear in AqSolDB&rsquo;s {overlap.aqsoldb.toLocaleString("en-US")} rows. Some molecules appear more than once there, which is why the rows outnumber the molecules.
              </li>
            </ul>
          </div>
        </section>

        <section className="block" id="highlights" aria-labelledby="hl-title">
          <div className="block-head">
            <h2 id="hl-title">The atom highlights were tested before they went on the page</h2>
            <p className="block-plain">
              The Predict page can colour each atom by how much it pushes a prediction up or down. Nobody can measure which atoms a neural network really uses, so the highlights were held to checks that can fail,
              on molecules the models never saw.
            </p>
          </div>
          <div className="block-body">
            <HighlightChecks />
            <ul className="findings">
              <li>
                <strong>They add up.</strong> The shares of all atoms plus the network&rsquo;s answer for a molecule with no atoms give back the prediction. The largest gap over the held-out molecules is{" "}
                {fmt(hl.solubility.sum_error.max, 3)} log mol/L for solubility, {fmt(hl.logP.sum_error.max, 3)} logD, {fmt(hl.hydration_energy.sum_error.max, 2)} kcal/mol for hydration energy and{" "}
                {fmt(hl.toxicity.sum_error.max, 3)} log-odds for the toxicity assays.
              </li>
              <li>
                <strong>They rank atoms like deleting them does.</strong> Take each atom out of the graph in turn and see how far the prediction moves: that order agrees with the highlights at {fmt(hl.solubility.rho_removal.mean, 2)}{" "}
                for solubility, {fmt(hl.logP.rho_removal.mean, 2)} for lipophilicity, {fmt(hl.hydration_energy.rho_removal.mean, 2)} for hydration energy and {fmt(hl.toxicity.rho_removal.mean, 2)} on average over the
                12 toxicity assays. With the highlights shuffled inside each molecule it is {formatSigned(hl.solubility.rho_removal_shuffled.mean, 2)}, {formatSigned(hl.logP.rho_removal_shuffled.mean, 2)},{" "}
                {formatSigned(hl.hydration_energy.rho_removal_shuffled.mean, 2)} and {formatSigned(hl.toxicity.rho_removal_shuffled.mean, 2)}.
              </li>
              <li>
                <strong>The atom they name matters.</strong> Deleting the atom with the highest share lowers the prediction more than deleting a typical atom does in {pct(hl.solubility.top_atom_beats_typical.mean)},{" "}
                {pct(hl.logP.top_atom_beats_typical.mean)} and {pct(hl.hydration_energy.top_atom_beats_typical.mean)} of molecules (solubility, lipophilicity, hydration energy) and {pct(hl.toxicity.top_atom_beats_typical.low)} to{" "}
                {pct(hl.toxicity.top_atom_beats_typical.high)} for the toxicity assays. Chance is 50%. Hydration energy is the weakest, and it has the smallest test set, {hl.hydration_energy.rho_removal.n_molecules} molecules.
              </li>
              <li>
                <strong>They come from what the network learned.</strong> Polar atoms (N and O) are credited in the textbook direction, compared with carbon, in {pct(hl.solubility.polar_expected_sign.mean)} of molecules for solubility,{" "}
                {pct(hl.logP.polar_expected_sign.mean)} for lipophilicity and {pct(hl.hydration_energy.polar_expected_sign.mean)} for hydration energy. A network with the same shape and random weights gets{" "}
                {pct(hl.solubility.polar_expected_sign_reinit.mean)}, {pct(hl.logP.polar_expected_sign_reinit.mean)} and {pct(hl.hydration_energy.polar_expected_sign_reinit.mean)}, which is chance. The sizes of its shares line up with the trained
                network&rsquo;s only weakly: {formatSigned(hl.solubility.rho_reinit_abs.mean, 2)}, {formatSigned(hl.logP.rho_reinit_abs.mean, 2)} and {formatSigned(hl.hydration_energy.rho_reinit_abs.mean, 2)} for the three regression
                outputs, and between {formatSigned(hl.toxicity.rho_reinit_abs.low, 2)} and {formatSigned(hl.toxicity.rho_reinit_abs.high, 2)} across the toxicity assays.
              </li>
              <li>
                <strong>They do not change when the model is trained again.</strong> Models trained with two other seeds on the same split highlight the same atoms: {fmt(hl.solubility.rho_other_seeds.mean, 2)} for solubility,{" "}
                {fmt(hl.logP.rho_other_seeds.mean, 2)} for lipophilicity, {fmt(hl.hydration_energy.rho_other_seeds.mean, 2)} for hydration energy and {fmt(hl.toxicity.rho_other_seeds.mean, 2)} on average over the toxicity assays.
              </li>
            </ul>
            <p className="block-plain block-caution">
              What this does not show. Deleting an atom leaves a graph that is not a real molecule, so these checks measure how the models behave, not what the chemistry is. One trained model per dataset was checked, plus the
              retrained ones. A highlight is faithful to the model even when the model is wrong: the weakest toxicity assay, {weakestAssay.label.toLowerCase()}, has an AUC of {weakestAssay.auc_mean.toFixed(2)}, and its highlights
              deserve correspondingly less trust. The numbers are in <code>results/explain_faithfulness.md</code>.
            </p>
          </div>
        </section>

        <section className="block block-last" aria-labelledby="open-title">
          <div className="block-head">
            <h2 id="open-title">Still open</h2>
            <p className="block-plain">Things that are not resolved, so nobody has to find out later.</p>
          </div>
          <div className="block-body">
            <dl className="method open">
              <div>
                <dt>The old FreeSolv figure</dt>
                <dd>About 1.05 kcal/mol, from one seed on Chemprop v1. Five random splits with Chemprop 2.3.1 give 1.70 &plusmn; 0.14 kcal/mol. The cause was not isolated: the framework version and the number of seeds both differ.</dd>
              </div>
              <div>
                <dt>No tuning</dt>
                <dd>Every model uses default settings. Hyperparameter search could move the Chemprop numbers, and the random forest&rsquo;s.</dd>
              </div>
              <div>
                <dt>Uncertainty</dt>
                <dd>The ensemble spread is a weak error signal and is not calibrated, so the app shows no error bar from it. See the Results page.</dd>
              </div>
              <div>
                <dt>Highlights far from the training data</dt>
                <dd>The checks use held-out molecules from the same four datasets. Molecules unlike anything the models were trained on, such as very small, charged or metal-containing ones, were not tested separately, and the models are less accurate there.</dd>
              </div>
              {toxScaffoldLoss && (
                <div>
                  <dt>Tox21 on new scaffolds</dt>
                  <dd>
                    On scaffold splits the random forest scores a higher AUC than Chemprop, {fmt(toxRf.mean, 3)} against {fmt(toxChem.mean, 3)}. Why was not investigated.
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
