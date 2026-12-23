import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion, useSpring, useTransform } from "framer-motion";
import Strip from "./Strip";
import { PROPERTIES, PROPERTY_ORDER, comparisonText, formatSigned, formatValue, referenceFor, toxicity as toxReference } from "../lib/properties";
import { signed } from "../lib/explain";

const SPRING = { stiffness: 100, damping: 15, mass: 1 };
const OPEN = { duration: 0.26, ease: [0.22, 0.7, 0.2, 1] };
const GROUPS = { NR: "Nuclear receptor", SR: "Stress response" };

// A change since the last molecule, shown beside a number for a few seconds after an atom is swapped.
function useBadge(change) {
  const [shown, setShown] = useState(null);
  useEffect(() => {
    if (change == null) {
      setShown(null);
      return undefined;
    }
    setShown(change);
    const id = setTimeout(() => setShown(null), 5000);
    return () => clearTimeout(id);
  }, [change]);
  return shown;
}

function Badge({ change, digits }) {
  return (
    <AnimatePresence>
      {change != null && (
        <motion.span className={`delta ${change > 0 ? "is-up" : "is-down"}`} initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 30 }}>
          {signed(change, digits)}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

function PropertyRow({ propKey, value, previous, selected, onSelect, headRef, loading }) {
  const prop = PROPERTIES[propKey];
  const ref = referenceFor(propKey);
  const reduce = useReducedMotion();
  const spring = useSpring(ref.mean, SPRING);
  const text = useTransform(spring, (v) => formatValue(propKey, v));
  const has = value != null;

  useEffect(() => {
    if (!has) spring.jump(ref.mean);
    else if (reduce) spring.jump(value);
    else spring.set(value);
  }, [has, value, reduce, spring, ref.mean]);

  const rounded = (v) => Number(formatSigned(v, prop.digits).replace("\u2212", "-"));
  const change = has && previous != null && rounded(value) !== rounded(previous) ? rounded(value) - rounded(previous) : null;
  const badge = useBadge(change != null ? Math.round(change * 10 ** prop.digits) / 10 ** prop.digits : null);

  return (
    <li className={`answer ${selected ? "is-selected" : ""}`}>
      <button type="button" role="radio" aria-checked={selected} tabIndex={selected ? 0 : -1} className="answer-head" onClick={onSelect} ref={headRef}>
        <span className="answer-name">{prop.title}</span>
        <span className={`answer-value ${has ? "" : "is-empty"}`}>
          <Badge change={badge} digits={prop.digits} />
          <motion.span className="num answer-number">{text}</motion.span>
          <span className="answer-unit">{prop.unit}</span>
        </span>
      </button>

      <AnimatePresence initial={false}>
        {selected && (
          <motion.div className="answer-body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={OPEN}>
            <div className="answer-inner">
              <p className="answer-plain">{prop.plain}</p>
              <Strip propKey={propKey} value={has ? value : null} spring={spring} />
              <ul className="strip-legend">
                <li>
                  <span className="swatch swatch-measured" aria-hidden="true" />
                  Measured data
                </li>
                {has && (
                  <>
                    <li>
                      <span className="swatch swatch-near" aria-hidden="true" />
                      Typical error ±{formatSigned(ref.rmse.random.mean, prop.digits)}
                    </li>
                    <li>
                      <span className="swatch swatch-wide" aria-hidden="true" />
                      New scaffolds ±{formatSigned(ref.rmse.scaffold.mean, prop.digits)}
                    </li>
                  </>
                )}
              </ul>
              <p className="answer-sentence">{has ? comparisonText(propKey, value) : loading ? "Running the model." : "Press Predict to place a molecule on this scale."}</p>
              <p className="answer-more">
                <Link to="/results">How the error was measured</Link>
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

function AssayRow({ assay, score, flagged, picked, onPick }) {
  const has = score != null;
  return (
    <motion.li layout="position" className={`tox-row ${flagged ? "is-flagged" : ""} ${picked ? "is-picked" : ""}`} transition={{ type: "spring", stiffness: 380, damping: 36 }}>
      <button type="button" className="tox-button" aria-pressed={picked} onClick={onPick} title={assay.blurb}>
        <span className="tox-name">
          <span className="tox-label">{assay.label}</span>
          <span className="tox-group">{GROUPS[assay.group]}</span>
        </span>
        <span className="tox-track" aria-hidden="true">
          <motion.span className="tox-fill" initial={false} animate={{ scaleX: has ? Math.max(score, 0.008) : 0 }} transition={{ type: "spring", stiffness: 170, damping: 24 }} />
          <span className="tox-base" style={{ left: `${assay.base_rate * 100}%` }} />
          <span className="tox-threshold" />
        </span>
        <span className="tox-score num">{has ? score.toFixed(2) : "\u2014"}</span>
      </button>
    </motion.li>
  );
}

function ToxicityRow({ toxicity, previous, selected, onSelect, assay, onAssay, headRef, loading }) {
  const [showAll, setShowAll] = useState(false);
  const has = Boolean(toxicity);
  const rows = toxReference.assays
    .map((a) => ({ assay: a, score: has ? toxicity[a.id]?.probability ?? null : null, flagged: has ? Boolean(toxicity[a.id]?.toxic) : false }))
    .sort((a, b) => (has ? (b.score ?? 0) - (a.score ?? 0) : 0));
  const flagged = rows.filter((r) => r.flagged).length;
  const before = previous ? Object.values(previous).filter((t) => t.toxic).length : null;
  const badge = useBadge(has && before != null && before !== flagged ? flagged - before : null);
  const visible = showAll ? rows : rows.slice(0, 3);
  const current = toxReference.assays.find((a) => a.id === assay);
  const { random } = toxReference.auc;

  return (
    <li className={`answer ${selected ? "is-selected" : ""}`}>
      <button type="button" role="radio" aria-checked={selected} tabIndex={selected ? 0 : -1} className="answer-head" onClick={onSelect} ref={headRef}>
        <span className="answer-name">Toxicity screen</span>
        <span className={`answer-value ${has ? "" : "is-empty"}`}>
          <Badge change={badge} digits={0} />
          <span className="num answer-number">{has ? flagged : "\u2013"}</span>
          <span className="answer-unit">of 12 flagged</span>
        </span>
      </button>

      <AnimatePresence initial={false}>
        {selected && (
          <motion.div className="answer-body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={OPEN}>
            <div className="answer-inner">
              <p className="answer-plain">Twelve Tox21 cell assays. Pick one to see its atoms.</p>
              {!has && <p className="answer-sentence">{loading ? "Running the model." : "Press Predict to score a molecule."}</p>}
              <ul className="tox-list">
                {visible.map((r) => (
                  <AssayRow key={r.assay.id} assay={r.assay} score={r.score} flagged={r.flagged} picked={r.assay.id === assay} onPick={() => onAssay(r.assay.id)} />
                ))}
              </ul>
              <button type="button" className="link-button" onClick={() => setShowAll((v) => !v)} aria-expanded={showAll}>
                {showAll ? "Top three only" : `All ${rows.length} assays`}
              </button>
              <ul className="strip-legend">
                <li>
                  <span className="tick-key tick-key-threshold" aria-hidden="true" />
                  0.5 flags it
                </li>
                <li>
                  <span className="tick-key tick-key-base" aria-hidden="true" />
                  Share active in training
                </li>
                {current && <li>This assay: AUC {current.auc_mean.toFixed(2)}</li>}
              </ul>
              <p className="answer-more">
                Scores rank molecules; they are not probabilities (mean AUC {random.mean.toFixed(2)}). <Link to="/results">Details</Link>
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

const KEYS = [...PROPERTY_ORDER, "toxicity"];

// The four answers. Selecting one chooses what the atoms on the plate explain.
export default function AnswerList({ result, previous, loading, choice, onChoice }) {
  const heads = useRef({});

  const move = (event) => {
    if (!event.target.closest(".answer-head")) return;
    const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" || event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = KEYS.indexOf(choice.output);
    const next = KEYS[(at + step + KEYS.length) % KEYS.length];
    onChoice({ ...choice, output: next });
    heads.current[next]?.focus();
  };

  return (
    <ul className="answers" role="radiogroup" aria-label="Property to explain" onKeyDown={move}>
      {PROPERTY_ORDER.map((key) => (
        <PropertyRow
          key={key}
          propKey={key}
          value={result ? result[key] : null}
          previous={previous ? previous[key] : null}
          selected={choice.output === key}
          onSelect={() => onChoice({ ...choice, output: key })}
          headRef={(node) => (heads.current[key] = node)}
          loading={loading}
        />
      ))}
      <ToxicityRow
        toxicity={result ? result.toxicity : null}
        previous={previous ? previous.toxicity : null}
        selected={choice.output === "toxicity"}
        onSelect={() => onChoice({ ...choice, output: "toxicity" })}
        assay={choice.assay}
        onAssay={(assay) => onChoice({ output: "toxicity", assay })}
        headRef={(node) => (heads.current.toxicity = node)}
        loading={loading}
      />
    </ul>
  );
}
