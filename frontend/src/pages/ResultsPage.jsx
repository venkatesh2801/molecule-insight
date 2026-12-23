import { useMemo, useState } from "react";
import { scaleLinear } from "d3-scale";
import DatasetPicker from "../components/DatasetPicker";
import Switch from "../components/Switch";
import Dumbbell from "../components/Dumbbell";
import SimilarityBars from "../components/SimilarityBars";
import CoverageChart from "../components/CoverageChart";
import { DATASETS, MODELS, cell, crossCell, pm, seedWins, similarity, uncertainty, verdict } from "../lib/evaluation";

const niceMax = (value) => scaleLinear().domain([0, value]).nice(5).domain()[1];
const count = (n) => n.toLocaleString("en-US");

function buildRows(ds) {
  return ["chemprop", "rf_morgan", "train_mean"]
    .map((key) => ({ model: MODELS[key], a: cell(ds.key, "random", key), b: cell(ds.key, "scaffold", key) }))
    .filter((r) => r.a && r.b)
    .map((r) => ({ id: r.model.key, label: r.model.label, note: r.model.note, color: r.model.color, a: r.a, b: r.b }));
}

function domainFor(ds, rows) {
  if (ds.metric === "auc") return [0.5, 0.9];
  const top = Math.max(...rows.flatMap((r) => [r.a.mean + r.a.sd, r.b.mean + r.b.sd, ...r.a.values, ...r.b.values]));
  return [0, niceMax(top * 1.04)];
}

// One or two short sentences, built from the same numbers the chart draws.
function takeaway(ds) {
  const split = (key) => ({ v: verdict(ds.key, key), ...seedWins(ds.key, key, "chemprop", "rf_morgan") });
  const r = split("random");
  const c = split("scaffold");
  const of = r.of;
  if (r.v === "win" && c.v === "win") {
    if (r.wins === of && c.wins === of) return `Chemprop is ahead of the forest on both splits, in every one of ${of} seeds.`;
    return `Chemprop is ahead on both splits: ${r.wins} of ${of} seeds on random, ${c.wins} of ${of} on scaffold.`;
  }
  const phrase = (x) => {
    if (x.v === "win") return `Chemprop is ahead (${x.wins} of ${x.of} seeds)`;
    if (x.v === "loss") return `the forest is ahead (Chemprop wins ${x.wins} of ${x.of} seeds)`;
    return `it is a tie, within seed noise (Chemprop ahead in ${x.wins} of ${x.of} seeds)`;
  };
  return `On random splits ${phrase(r)}. On scaffold splits ${phrase(c)}.`;
}

function AccuracyBlock() {
  const [key, setKey] = useState("esol");
  const [seeds, setSeeds] = useState(true);
  const ds = DATASETS.find((d) => d.key === key);
  const rows = useMemo(() => buildRows(ds), [ds]);
  const domain = useMemo(() => domainFor(ds, rows), [ds, rows]);
  const chem = rows[0];

  return (
    <section className="block" id="accuracy" aria-labelledby="acc-title">
      <div className="block-head">
        <h2 id="acc-title">Accuracy</h2>
        <DatasetPicker active={key} onPick={setKey} panelId="acc-panel" />
      </div>

      <div className="block-body" role="tabpanel" id="acc-panel" aria-labelledby={`tab-${key}`}>
        <div className="chart-head">
          <p className="chart-note">
            {chem.a.nTest} test molecules per split, {chem.a.n} seeds
          </p>
          <Switch checked={seeds} onChange={setSeeds}>
            Show every seed
          </Switch>
        </div>

        <Dumbbell
          rows={rows}
          seriesA={{ label: "Random split" }}
          seriesB={{ label: "Scaffold split" }}
          domain={domain}
          unit={ds.metric === "auc" ? "AUC, higher is better" : `RMSE in ${ds.unit}, lower is better`}
          digits={ds.digits}
          reference={ds.metric === "auc" ? { value: 0.5, label: "chance" } : null}
          showSeeds={seeds}
        />

        <p className="takeaway">{takeaway(ds)}</p>
      </div>
    </section>
  );
}

function CrossBlock() {
  const rows = ["chemprop", "rf_morgan", "train_mean"].map((m) => ({
    id: m,
    label: MODELS[m].label,
    note: MODELS[m].note,
    color: MODELS[m].color,
    a: crossCell("external", m)
  }));
  const top = Math.max(...rows.flatMap((r) => [r.a.mean + r.a.sd, ...r.a.values]));
  const domain = [0, niceMax(top * 1.04)];
  const chem = rows[0].a;

  return (
    <section className="block" aria-labelledby="cross-title">
      <div className="block-head">
        <h2 id="cross-title">Train on AqSolDB, test on ESOL</h2>
      </div>
      <div className="block-body">
        <p className="block-plain">
          AqSolDB contains every ESOL molecule, so those were removed before training. Trained on {count(chem.nTrain)} compounds, scored on all {count(chem.nTest)} ESOL molecules, {chem.n} seeds.
        </p>
        <Dumbbell rows={rows} seriesA={{ label: "Mean" }} domain={domain} unit="RMSE in log10 mol/L, lower is better" digits={2} reference={null} showSeeds />
      </div>
    </section>
  );
}

function SimilarityBlock() {
  const all = similarity.find((b) => b.bin === "all");
  const parts = similarity.filter((b) => b.bin !== "all");
  const worst = parts[0];
  const closest = parts[parts.length - 1];
  const best = parts.reduce((a, b) => (b.rmse < a.rmse ? b : a));
  const closestIsBest = best === closest;
  return (
    <section className="block" aria-labelledby="sim-title">
      <div className="block-head">
        <h2 id="sim-title">Unfamiliar molecules</h2>
      </div>
      <div className="block-body">
        <p className="block-plain">The same Chemprop models, grouped by how close each ESOL molecule is to anything in the AqSolDB training set.</p>
        <SimilarityBars bins={similarity} unit="log10 mol/L" />
        <p className="takeaway">
          Below 0.4 similarity the RMSE is {worst.rmse.toFixed(2)} log10 mol/L, {Math.round((worst.rmse / all.rmse - 1) * 100)}% above the overall {all.rmse.toFixed(2)}.
          {closestIsBest ? " Error falls steadily as molecules get more familiar." : " It is not a clean slope: the most familiar group is not the most accurate. Treat distance as a warning, not a measurement."}
        </p>
      </div>
    </section>
  );
}

function UncertaintyBlock() {
  const lo = Math.min(...uncertainty.map((u) => u.coverage_196sd));
  const hi = Math.max(...uncertainty.map((u) => u.coverage_196sd));
  const flaggedWorse = uncertainty.filter((u) => u.rmse_flag_sd > u.rmse_rest_sd).length;
  return (
    <section className="block" aria-labelledby="unc-title">
      <div className="block-head">
        <h2 id="unc-title">Can it tell when it is wrong?</h2>
      </div>
      <div className="block-body">
        <p className="block-plain">Five Chemprop models trained from different seeds disagree more on some molecules. An interval of &plusmn;1.96 standard deviations of that disagreement should hold the true value 95% of the time.</p>
        <CoverageChart rows={uncertainty} />
        <p className="takeaway">
          It held {Math.round(lo * 100)}% to {Math.round(hi * 100)}%, so these are not error bars and the app draws none. As a rough flag it still works: the fifth of molecules with the most spread had a higher RMSE than the rest in{" "}
          {flaggedWorse} of {uncertainty.length} settings.
        </p>
      </div>
    </section>
  );
}

export default function ResultsPage() {
  return (
    <div className="page results">
      <header className="page-head">
        <h1>How well do they predict new molecules?</h1>
        <p className="lede">Chemprop against a random forest, scored on molecules held out of training.</p>
      </header>

      <div className="blocks">
        <AccuracyBlock />
        <CrossBlock />
        <SimilarityBlock />
        <UncertaintyBlock />

        <section className="block block-last" aria-labelledby="method-title">
          <div className="block-head">
            <h2 id="method-title">Method</h2>
          </div>
          <div className="block-body">
            <dl className="method">
              <div>
                <dt>Models</dt>
                <dd>Chemprop 2.3.1, 30 epochs, default settings, on CPU. Random forest: 500 trees on Morgan fingerprints (radius 2, 2,048 bits). Baseline: the training mean.</dd>
              </div>
              <div>
                <dt>Splits</dt>
                <dd>Random: 80/10/10, a new split for every seed. Scaffold: Bemis&ndash;Murcko scaffolds with the largest groups in training, the same split for every seed.</dd>
              </div>
              <div>
                <dt>Numbers</dt>
                <dd>Mean &plusmn; sample standard deviation over five seeds. RMSE is in each dataset&rsquo;s own unit. Tox21 is the mean AUC over 12 assays, skipping untested compounds.</dd>
              </div>
              <div>
                <dt>Ahead or tie</dt>
                <dd>Ahead means the gap between the two means is larger than the bigger of their standard deviations. Anything smaller is a tie.</dd>
              </div>
              <div>
                <dt>Reproduce</dt>
                <dd>
                  <code>python main/scripts/run_eval.py</code>, about 1.5 hours on 4 CPU cores. See the README.
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}
