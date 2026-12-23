import { useRef } from "react";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { DATASETS, cell, fmt, verdict } from "../lib/evaluation";

const SPLITS = [
  { key: "random", label: "Random" },
  { key: "scaffold", label: "Scaffold" }
];

const WORDS = { win: "Chemprop ahead", loss: "forest ahead", tie: "tie" };

function Marker({ kind, delay }) {
  const reduce = useReducedMotion();
  return (
    <motion.svg
      className={`marker is-${kind}`}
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

// The dataset list doubles as the scoreboard: every row says who is ahead on each split before it is opened.
export default function DatasetPicker({ active, onPick, panelId }) {
  const refs = useRef({});

  const rows = DATASETS.map((ds) => ({
    ds,
    splits: SPLITS.map((split) => ({
      ...split,
      verdict: verdict(ds.key, split.key),
      chem: cell(ds.key, split.key, "chemprop").mean,
      forest: cell(ds.key, split.key, "rf_morgan").mean
    }))
  }));

  const onKeyDown = (event, index) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    let target = null;
    if (step) target = (index + step + rows.length) % rows.length;
    if (event.key === "Home") target = 0;
    if (event.key === "End") target = rows.length - 1;
    if (target === null) return;
    event.preventDefault();
    const next = rows[target].ds.key;
    onPick(next);
    refs.current[next]?.focus();
  };

  return (
    <div className="picker">
      <LayoutGroup id="dataset-picker">
        <div className="picker-list" role="tablist" aria-label="Dataset" aria-orientation="vertical">
          {rows.map(({ ds, splits }, index) => {
            const selected = ds.key === active;
            return (
              <button
                key={ds.key}
                ref={(node) => (refs.current[ds.key] = node)}
                type="button"
                role="tab"
                id={`tab-${ds.key}`}
                aria-selected={selected}
                aria-controls={panelId}
                tabIndex={selected ? 0 : -1}
                className="picker-tab"
                aria-label={`${ds.label}, ${ds.subject.toLowerCase()}. ${splits
                  .map((s) => `${s.label} split: ${WORDS[s.verdict]}, ${fmt(s.chem, ds.digits)} against ${fmt(s.forest, ds.digits)}`)
                  .join(". ")}.`}
                onClick={() => onPick(ds.key)}
                onKeyDown={(event) => onKeyDown(event, index)}
              >
                {selected && <motion.span layoutId="picker-bar" className="picker-bar" transition={{ type: "spring", stiffness: 520, damping: 38 }} />}
                <span className="picker-name">
                  <strong>{ds.label}</strong>
                  <small>{ds.subject}</small>
                </span>
                {splits.map((s, si) => (
                  <span key={s.key} className={`picker-split is-${s.verdict}`}>
                    <Marker kind={s.verdict} delay={0.25 + (index * 2 + si) * 0.06} />
                    <span className="picker-split-name">{s.label}</span>
                    <span className="picker-nums num">
                      <b>{fmt(s.chem, ds.digits)}</b>
                      <i>vs</i>
                      {fmt(s.forest, ds.digits)}
                    </span>
                  </span>
                ))}
              </button>
            );
          })}
        </div>
      </LayoutGroup>
      <p className="picker-note">Blue is Chemprop, grey the random forest. A ring means a tie.</p>
    </div>
  );
}
