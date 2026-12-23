import { motion, useReducedMotion } from "framer-motion";
import { DATASETS, cell, fmt, verdict } from "../lib/evaluation";

const SPLITS = [
  { key: "random", label: "Random split" },
  { key: "scaffold", label: "Scaffold split" }
];

const WORDS = { win: "Chemprop ahead", loss: "Forest ahead", tie: "Tie" };

function Marker({ kind, delay }) {
  const reduce = useReducedMotion();
  return (
    <motion.svg
      className={`score-marker is-${kind}`}
      width="12"
      height="12"
      viewBox="0 0 12 12"
      aria-hidden="true"
      initial={reduce ? false : { scale: 0 }}
      animate={{ scale: 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 16, delay }}
    >
      {kind === "tie" ? <circle cx="6" cy="6" r="4.2" fill="none" strokeWidth="1.6" /> : <circle cx="6" cy="6" r="5" />}
    </motion.svg>
  );
}

// One row per dataset: who is ahead, on which split, and by how much. Selecting a row opens its seeds below.
export default function Scoreboard({ active, onPick }) {
  const rows = DATASETS.map((ds) => ({
    ds,
    cells: SPLITS.map((s) => {
      const chem = cell(ds.key, s.key, "chemprop");
      const forest = cell(ds.key, s.key, "rf_morgan");
      return { split: s, verdict: verdict(ds.key, s.key), chem: chem.mean, forest: forest.mean };
    })
  }));

  return (
    <div className="score">
      <p className="score-title">Chemprop against a random forest</p>
      <div className="score-head" aria-hidden="true">
        <span />
        {SPLITS.map((s) => (
          <span key={s.key}>{s.label}</span>
        ))}
      </div>
      <ul className="score-list">
        {rows.map(({ ds, cells }, ri) => (
          <li key={ds.key}>
            <button
              type="button"
              className="score-row"
              aria-pressed={active === ds.key}
              aria-label={`${ds.label}. ${cells.map((c) => `${c.split.label}: ${WORDS[c.verdict]}`).join(". ")}. Show the seeds.`}
              onClick={() => onPick(ds.key)}
            >
              <span className="score-name">
                {ds.label}
                <small>{ds.metric === "auc" ? "AUC" : `RMSE, ${ds.unit}`}</small>
              </span>
              {cells.map((c, ci) => (
                <span key={c.split.key} className={`score-cell is-${c.verdict}`}>
                  <span className="score-word">
                    <Marker kind={c.verdict} delay={0.45 + (ri * 2 + ci) * 0.07} />
                    {WORDS[c.verdict]}
                  </span>
                  <span className="score-nums num">
                    {fmt(c.chem, ds.digits)} vs {fmt(c.forest, ds.digits)}
                  </span>
                </span>
              ))}
            </button>
          </li>
        ))}
      </ul>
      <p className="score-note">Chemprop first. A win or loss needs a gap larger than the seed-to-seed spread.</p>
    </div>
  );
}
