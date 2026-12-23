import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { scaleLinear } from "d3-scale";
import Segmented from "../components/Segmented";
import Switch from "../components/Switch";
import Dumbbell from "../components/Dumbbell";
import SimilarityBars from "../components/SimilarityBars";
import CoverageChart from "../components/CoverageChart";
import Scoreboard from "../components/Scoreboard";
import { DATASETS, MODELS, cell, crossCell, fmt, listOf, pm, seedWins, similarity, uncertainty, verdict } from "../lib/evaluation";

function CountUp({ value, digits }) {
  const reduce = useReducedMotion();
  const spring = useSpring(value, { stiffness: 110, damping: 18 });
  const text = useTransform(spring, (v) => v.toFixed(digits));
  useEffect(() => {
    if (reduce) spring.jump(value);
    else spring.set(value);
  }, [value, reduce, spring]);
  return <motion.span className="num">{text}</motion.span>;
}

const niceMax = (value) => scaleLinear().domain([0, value]).nice(5).domain()[1];

function buildRows(ds) {
  const order = ["chemprop", "rf_morgan", "train_mean"];
  return order
    .map((key) => ({ model: MODELS[key], a: cell(ds.key, "random", key), b: cell(ds.key, "scaffold", key) }))
    .filter((r) => r.a && r.b)
    .map((r) => ({ id: r.model.key, label: r.model.label, note: r.model.note, color: r.model.color, a: r.a, b: r.b }));
}

function domainFor(ds, rows) {
  if (ds.metric === "auc") return [0.5, 0.9];
  const top = Math.max(...rows.flatMap((r) => [r.a.mean + r.a.sd, r.b.mean + r.b.sd, ...r.a.values, ...r.b.values]));
  return [0, niceMax(top * 1.04)];
}

function accuracyFindings(ds) {
  const d = ds.digits;
  const metric = ds.metric === "auc" ? "AUC" : "RMSE";
  const c = { r: cell(ds.key, "random", "chemprop"), s: cell(ds.key, "scaffold", "chemprop") };
  const f = { r: cell(ds.key, "random", "rf_morgan"), s: cell(ds.key, "scaffold", "rf_morgan") };
  const m = { r: cell(ds.key, "random", "train_mean") };
  const wr = seedWins(ds.key, "random", "chemprop", "rf_morgan");
  const ws = seedWins(ds.key, "scaffold", "chemprop", "rf_morgan");
  const unit = ds.metric === "auc" ? "" : ` ${ds.unit}`;
  const out = [];

  out.push(
    `On random splits Chemprop scores ${metric} ${pm(c.r, d)}${unit}, against ${pm(f.r, d)} for the random forest${m.r ? ` and ${pm(m.r, d)} for always guessing the training mean` : ""}. It is ahead of the forest in ${wr.wins} of ${wr.of} seeds.`
  );

  const change = ds.metric === "auc" ? `${fmt(c.r.mean - c.s.mean, d)} lower` : `${Math.round((c.s.mean / c.r.mean - 1) * 100)}% more error`;
  out.push(
    `On scaffold splits, which keep whole ring systems out of training, Chemprop moves to ${pm(c.s, d)}${unit} (${change}) and the forest to ${pm(f.s, d)}. Chemprop is ahead in ${ws.wins} of ${ws.of} seeds.`
  );

  const v = verdict(ds.key, "scaffold");
  if (v === "loss") out.push("On this dataset the simpler model is the better one on new scaffolds, and the gap is larger than the seed-to-seed noise.");
  if (v === "tie") out.push("The gap is within the seed-to-seed noise.");
  return out;
}

function headlineSentences() {
  const sentence = (split) => {
    const groups = { win: [], tie: [], loss: [] };
    for (const ds of DATASETS) groups[verdict(ds.key, split)].push(ds.label);
    const parts = [];
    if (groups.win.length) parts.push(`beats a random forest on ${listOf(groups.win)}`);
    if (groups.tie.length) parts.push(`ties on ${listOf(groups.tie)}`);
    if (groups.loss.length) parts.push(`loses on ${listOf(groups.loss)}`);
    return parts.join(", ");
  };
  return `On random splits Chemprop ${sentence("random")}. On scaffold splits it ${sentence("scaffold")}.`;
}

function AccuracyBlock({ datasetKey: key, onDatasetChange: setKey }) {
  const [seeds, setSeeds] = useState(true);
  const ds = DATASETS.find((d) => d.key === key);
  const rows = useMemo(() => buildRows(ds), [ds]);
  const domain = useMemo(() => domainFor(ds, rows), [ds, rows]);
  const chem = rows.find((r) => r.id === "chemprop");
  const reference = ds.metric === "auc" ? { value: 0.5, label: "chance" } : null;
  const findings = useMemo(() => accuracyFindings(ds), [ds]);

  return (
    <section className="block" id="accuracy" aria-labelledby="acc-title">
      <div className="block-head">
        <h2 id="acc-title">Held-out accuracy</h2>
        <p className="block-plain">Each model was scored on molecules it never saw in training, five times with different seeds.</p>
        <p className="block-big">
          <CountUp value={chem.a.mean} digits={ds.digits} />
          <span className="block-unit">{ds.metric === "auc" ? "AUC" : ds.unit}</span>
        </p>
        <p className="block-caption">
          Chemprop on random splits ({ds.metric === "auc" ? "mean over 12 assays" : "RMSE"}, {chem.a.n} seeds, {chem.a.nTest} test molecules)
        </p>
        <p className="block-big block-big-second">
          <CountUp value={chem.b.mean} digits={ds.digits} />
          <span className="block-unit">scaffold split</span>
        </p>
      </div>

      <div className="block-body">
        <div className="controls">
          <Segmented label="Dataset" value={key} onChange={setKey} options={DATASETS.map((d) => ({ key: d.key, label: d.label, hint: d.subject }))} />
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
          reference={reference}
          showSeeds={seeds}
        />

        <ul className="findings">
          {findings.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function CrossBlock() {
  const order = ["chemprop", "rf_morgan", "train_mean"];
  const rows = order.map((m) => ({
    id: m,
    label: MODELS[m].label,
    note: MODELS[m].note,
    color: MODELS[m].color,
    a: crossCell("external", m),
    b: crossCell("leaky", m)
  }));
  const domain = [0, niceMax(Math.max(...rows.flatMap((r) => [r.a.mean + r.a.sd, r.b.mean + r.b.sd])) * 1.04)];
  const chem = rows[0];
  const forest = rows[1];

  return (
    <section className="block" aria-labelledby="cross-title">
      <div className="block-head">
        <h2 id="cross-title">Train on a bigger dataset, test on ESOL</h2>
        <p className="block-plain">
          AqSolDB has 9,980 compounds and contains all 1,128 ESOL molecules. Testing on molecules that were also in training measures memory, not prediction.
        </p>
      </div>
      <div className="block-body">
        <Dumbbell
          rows={rows}
          seriesA={{ label: "Shared molecules removed from training" }}
          seriesB={{ label: "Shared molecules left in" }}
          domain={domain}
          unit={`RMSE in log10 mol/L on all ${chem.a.nTest.toLocaleString("en-US")} ESOL molecules`}
          digits={2}
          reference={null}
          showSeeds
        />
        <ul className="findings">
          <li>
            With the shared molecules removed (n train {chem.a.nTrain.toLocaleString("en-US")}, {chem.a.n} seeds) Chemprop scores {pm(chem.a, 2)} log10 mol/L and the forest {pm(forest.a, 2)}.
          </li>
          <li>
            Leaving them in (n train {chem.b.nTrain.toLocaleString("en-US")}, {chem.b.n} seeds) flatters both: Chemprop drops to {pm(chem.b, 2)} and the forest to {pm(forest.b, 2)}. The forest gains most because it can memorise.
          </li>
        </ul>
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
  return (
    <section className="block" aria-labelledby="sim-title">
      <div className="block-head">
        <h2 id="sim-title">Error grows for unfamiliar molecules</h2>
        <p className="block-plain">Chemprop trained on AqSolDB, scored on ESOL, grouped by how close each molecule is to anything in the training set.</p>
      </div>
      <div className="block-body">
        <SimilarityBars bins={similarity} unit="log10 mol/L" />
        <ul className="findings">
          <li>
            Molecules with a similarity below 0.4 have an RMSE of {worst.rmse.toFixed(3)} log10 mol/L, {Math.round((worst.rmse / all.rmse - 1) * 100)}% above the overall {all.rmse.toFixed(3)} (5 seeds, {worst.n} molecules).
          </li>
          <li>
            The pattern is not a clean slope. The most familiar group, at 0.8 or more, has an RMSE of {closest.rmse.toFixed(3)}, higher than the {best.rmse.toFixed(3)} of the {best.bin.replace("-", " to ")} group. Distance from the training set is a useful warning, not a measurement.
          </li>
        </ul>
      </div>
    </section>
  );
}

function UncertaintyBlock() {
  const lo = Math.min(...uncertainty.map((u) => u.coverage_196sd));
  const hi = Math.max(...uncertainty.map((u) => u.coverage_196sd));
  const rhoLo = Math.min(...uncertainty.map((u) => u.rho_sd));
  const rhoHi = Math.max(...uncertainty.map((u) => u.rho_sd));
  const flaggedWorse = uncertainty.filter((u) => u.rmse_flag_sd > u.rmse_rest_sd).length;
  return (
    <section className="block" aria-labelledby="unc-title">
      <div className="block-head">
        <h2 id="unc-title">Can the model tell when it is wrong?</h2>
        <p className="block-plain">
          Five Chemprop models trained from different seeds disagree more on some molecules than others. If that spread meant &ldquo;unsure&rdquo;, an interval of &plusmn;1.96 standard deviations would hold the true value 95% of the time.
        </p>
      </div>
      <div className="block-body">
        <CoverageChart rows={uncertainty} />
        <ul className="findings">
          <li>
            It held the true value {Math.round(lo * 100)}% to {Math.round(hi * 100)}% of the time. These are not error bars, and the app does not draw them.
          </li>
          <li>
            The Spearman correlation between spread and actual error is only {rhoLo.toFixed(2)} to {rhoHi.toFixed(2)}. Even so, the fifth of molecules with the highest spread had a higher RMSE than the rest in {flaggedWorse} of {uncertainty.length} settings, so spread works as a rough flag for review.
          </li>
        </ul>
      </div>
    </section>
  );
}

export default function ResultsPage() {
  const reduce = useReducedMotion();
  const [datasetKey, setDatasetKey] = useState("freesolv");

  const pick = (key) => {
    setDatasetKey(key);
    // Wait for the new dataset to be drawn so the scroll is not cut short by the re-render.
    requestAnimationFrame(() => {
      document.getElementById("accuracy")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    });
  };

  return (
    <div className="page results">
      <header className="results-head">
        <div className="results-head-text">
          <h1>How well do they predict molecules they have not seen?</h1>
          <p className="prose lede">
            {headlineSentences()} Every figure below is computed from the evaluation runs in the repository, with the split, the seed count and the units beside it.
          </p>
        </div>
        <Scoreboard active={datasetKey} onPick={pick} />
      </header>

      <div className="blocks">
        <AccuracyBlock datasetKey={datasetKey} onDatasetChange={setDatasetKey} />
        <CrossBlock />
        <SimilarityBlock />
        <UncertaintyBlock />

        <section className="block block-method" aria-labelledby="method-title">
          <div className="block-head">
            <h2 id="method-title">How this was measured</h2>
          </div>
          <div className="block-body">
            <dl className="method">
              <div>
                <dt>Models</dt>
                <dd>Chemprop 2.3.1 directed message-passing network, 30 epochs, default settings, trained on CPU. Random forest: 500 trees on Morgan fingerprints (radius 2, 2,048 bits). Baseline: the training mean.</dd>
              </div>
              <div>
                <dt>Splits</dt>
                <dd>Random: 80/10/10 with a new split for every seed. Scaffold: Bemis&ndash;Murcko scaffolds, largest groups to training, so the split is the same for every seed and only the model changes.</dd>
              </div>
              <div>
                <dt>Numbers</dt>
                <dd>Mean &plusmn; sample standard deviation over five seeds unless stated. RMSE is in each dataset&rsquo;s own unit. Tox21 is the mean AUC over 12 assays, skipping untested compounds.</dd>
              </div>
              <div>
                <dt>Win, tie or loss</dt>
                <dd>A win or loss means the gap between the two means is larger than the bigger of their two standard deviations across seeds. Anything smaller is called a tie.</dd>
              </div>
              <div>
                <dt>Not done</dt>
                <dd>No hyperparameter tuning, no GPU runs, no external test set beyond AqSolDB. Treat the models as a working baseline.</dd>
              </div>
              <div>
                <dt>Reproduce</dt>
                <dd>
                  <code>python main/scripts/run_eval.py</code> takes about 1.5 hours on 4 CPU cores. Details are in the README.
                </dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
    </div>
  );
}
