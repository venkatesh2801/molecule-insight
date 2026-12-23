import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { toxicity as toxReference } from "../lib/properties";

const GROUPS = { NR: "Nuclear receptor", SR: "Stress response" };

function Row({ assay, score, flagged, open, onToggle, onExplain }) {
  const has = score != null;
  return (
    <motion.li layout="position" className={`tox-row ${flagged ? "is-flagged" : ""}`} transition={{ type: "spring", stiffness: 380, damping: 36 }}>
      <button type="button" className="tox-button" aria-expanded={open} onClick={onToggle}>
        <span className="tox-name">
          <span className="tox-label">{assay.label}</span>
          <span className="tox-group">{GROUPS[assay.group]}</span>
        </span>
        <span className="tox-track" aria-hidden="true">
          <motion.span className="tox-fill" initial={false} animate={{ scaleX: has ? Math.max(score, 0.008) : 0 }} transition={{ type: "spring", stiffness: 170, damping: 24 }} />
          <span className="tox-base" style={{ left: `${assay.base_rate * 100}%` }} />
          <span className="tox-threshold" />
        </span>
        <span className="tox-score num">
          {has ? score.toFixed(2) : "\u2014"}
          {flagged && <span className="tox-flag">flagged</span>}
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            className="tox-detail"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.22, 0.7, 0.2, 1] }}
          >
            <div className="tox-detail-inner">
              <p>{assay.blurb}</p>
              {onExplain && (
                <button type="button" className="link-button" onClick={() => onExplain(assay.id)}>
                  Show which atoms decide this score
                </button>
              )}
              <p>
                In the training data, {(assay.base_rate * 100).toFixed(1)}% of the {assay.n_measured.toLocaleString("en-US")} molecules tested were active, and {(assay.missing * 100).toFixed(1)}% of labels were
                missing. Model quality for this assay: AUC {assay.auc_mean.toFixed(2)} ± {assay.auc_sd.toFixed(2)} on random splits ({assay.auc_runs} seeds).
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

export default function ToxList({ toxicity, loading, onExplain }) {
  const [showAll, setShowAll] = useState(false);
  const [openId, setOpenId] = useState(null);
  const has = Boolean(toxicity);

  const rows = toxReference.assays
    .map((assay) => ({ assay, score: has ? toxicity[assay.id]?.probability ?? null : null, flagged: has ? Boolean(toxicity[assay.id]?.toxic) : false }))
    .sort((a, b) => (has ? (b.score ?? 0) - (a.score ?? 0) : 0));
  const visible = showAll ? rows : rows.slice(0, 3);
  const flaggedCount = rows.filter((r) => r.flagged).length;
  const { random, scaffold } = toxReference.auc;

  return (
    <section className="readout readout-tox" aria-labelledby="readout-tox">
      <div className="readout-head">
        <h3 id="readout-tox">Toxicity screen</h3>
        <p className="readout-plain">Twelve cell-based assays from the Tox21 programme. A bar is the model&rsquo;s score for one assay.</p>
        <p className={`readout-value ${has ? "" : "is-empty"}`}>
          <span className="num readout-number">{has ? flaggedCount : rows.length}</span>
          <span className="readout-unit">{has ? "of 12 flagged" : "assays"}</span>
        </p>
        {!has && <p className="readout-ghost">{loading ? "Running the model" : "None scored yet"}</p>}
      </div>

      <div className="readout-body">
        <ul className="tox-list">
          {visible.map(({ assay, score, flagged }) => (
            <Row key={assay.id} assay={assay} score={score} flagged={flagged} open={openId === assay.id} onToggle={() => setOpenId(openId === assay.id ? null : assay.id)} onExplain={onExplain} />
          ))}
        </ul>

        <button type="button" className="link-button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
          {showAll ? "Show the top three only" : `Show all ${rows.length} assays`}
        </button>

        <ul className="strip-legend">
          <li>
            <span className="swatch swatch-near" aria-hidden="true" />
            Score from 0 to 1
          </li>
          <li>
            <span className="tick-key tick-key-threshold" aria-hidden="true" />
            0.5 flag threshold
          </li>
          <li>
            <span className="tick-key tick-key-base" aria-hidden="true" />
            Share of training molecules that were active
          </li>
        </ul>
        <p className="readout-method">
          Mean AUC over the 12 assays: {random.mean.toFixed(3)} ± {random.sd.toFixed(3)} on random splits and {scaffold.mean.toFixed(3)} ± {scaffold.sd.toFixed(3)} on scaffold splits ({random.seeds} seeds each, {random.n_test}{" "}
          test molecules). Scores rank molecules; they have not been checked for calibration, so do not read 0.8 as an 80% chance.
        </p>
      </div>
    </section>
  );
}
