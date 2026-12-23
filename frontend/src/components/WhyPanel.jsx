import { useMemo } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import Segmented from "./Segmented";
import Switch from "./Switch";
import { WHY_OUTPUTS, WHY_WORDS, formatSigned, toxicity as toxReference } from "../lib/properties";
import explainReference from "../data/explain.json";

const ROWS = 6;

// Which numbers the panel shows: one regression output, or one of the 12 assays.
export function pickShares(data, choice) {
  if (!data) return null;
  if (choice.output === "toxicity") {
    const entry = data.outputs.toxicity?.[choice.assay];
    return entry ? { ...entry, key: "toxicity" } : null;
  }
  const entry = data.outputs[choice.output];
  return entry ? { ...entry, key: choice.output } : null;
}

// The assay to open first: the one the model scores highest for this molecule.
export function topAssay(data) {
  const entries = Object.entries(data?.outputs?.toxicity || {});
  if (!entries.length) return null;
  return entries.reduce((best, entry) => (entry[1].probability > best[1].probability ? entry : best))[0];
}

export function scaleFor(key) {
  return explainReference.scale[key];
}

function signed(value, digits) {
  const text = formatSigned(value, digits);
  return value > 0 && Number(text) !== 0 ? `+${text}` : text;
}

function Ladder({ atoms, shares, scale, words, hover, onHover }) {
  const { rows, rest } = useMemo(() => {
    const order = shares.map((share, index) => ({ index, share })).sort((a, b) => Math.abs(b.share) - Math.abs(a.share));
    const top = order.slice(0, ROWS);
    const others = order.slice(ROWS);
    return { rows: top, rest: others.length ? { count: others.length, sum: others.reduce((total, o) => total + o.share, 0) } : null };
  }, [shares]);

  const bar = (share) => {
    const t = Math.min(1, Math.abs(share) / scale);
    return (
      <span className="ladder-track" aria-hidden="true">
        <span className="ladder-axis" />
        <motion.span
          className={`ladder-fill ${share >= 0 ? "is-up" : "is-down"}`}
          initial={false}
          animate={{ width: `${t * 50}%` }}
          transition={{ type: "spring", stiffness: 170, damping: 24 }}
        />
      </span>
    );
  };

  return (
    <ul className="ladder">
      {rows.map(({ index, share }) => (
        <li key={index}>
          <button
            type="button"
            className={`ladder-row ${hover === index ? "is-hover" : ""}`}
            onPointerEnter={() => onHover(index)}
            onPointerLeave={() => onHover(null)}
            onFocus={() => onHover(index)}
            onBlur={() => onHover(null)}
          >
            <span className="ladder-atom">
              {atoms[index]}
              <sub>{index + 1}</sub>
            </span>
            {bar(share)}
            <span className="ladder-value num">{signed(share, words.digits)}</span>
          </button>
        </li>
      ))}
      {rest && (
        <li className="ladder-rest">
          <span className="ladder-atom">
            {rest.count} more
          </span>
          {bar(rest.sum)}
          <span className="ladder-value num">{signed(rest.sum, words.digits)}</span>
        </li>
      )}
    </ul>
  );
}

export default function WhyPanel({ state, choice, onChoice, on, onToggle, hover, onHover, mismatch }) {
  const data = state.data;
  const picked = pickShares(data, choice);
  const words = WHY_WORDS[choice.output];
  const scale = scaleFor(choice.output);
  const assayList = useMemo(() => {
    if (!data?.outputs?.toxicity) return [];
    return toxReference.assays
      .map((assay) => ({ assay, probability: data.outputs.toxicity[assay.id]?.probability ?? 0 }))
      .sort((a, b) => b.probability - a.probability);
  }, [data]);
  const assay = choice.output === "toxicity" ? toxReference.assays.find((a) => a.id === choice.assay) : null;

  const options = WHY_OUTPUTS;
  const change = (key) => {
    if (key === "toxicity") onChoice({ output: key, assay: choice.assay || topAssay(data) });
    else onChoice({ output: key, assay: choice.assay });
  };

  const sum = picked ? picked.contributions.reduce((total, share) => total + share, 0) : 0;

  return (
    <section className="why" aria-labelledby="why-title">
      <div className="why-head">
        <h2 id="why-title">Why the model says this</h2>
        <Switch checked={on} onChange={onToggle}>
          Colour the atoms
        </Switch>
      </div>

      <AnimatePresence initial={false}>
        {on && (
          <motion.div
            className="why-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 0.7, 0.2, 1] }}
          >
            <div className="why-inner">
              <div className="why-tabs">
                <Segmented label="Property to explain" options={options} value={choice.output} onChange={change} />
              </div>

              {choice.output === "toxicity" && (
                <div className="why-assay">
                  <label htmlFor="why-assay-select">Assay</label>
                  <select id="why-assay-select" value={choice.assay || ""} onChange={(event) => onChoice({ output: "toxicity", assay: event.target.value })}>
                    {assayList.map(({ assay: a, probability }) => (
                      <option key={a.id} value={a.id}>
                        {a.label} (score {probability.toFixed(2)})
                      </option>
                    ))}
                  </select>
                  {assay && <span className="why-assay-note">The model&rsquo;s AUC for this assay is {assay.auc_mean.toFixed(2)}. Lower means the highlights deserve less trust.</span>}
                </div>
              )}

              {state.status === "loading" && (
                <div className="why-wait" role="status">
                  <span className="why-wait-bar" />
                  <span className="why-wait-bar" />
                  <span className="why-wait-bar" />
                  <span className="sr-only">Working out which atoms matter</span>
                </div>
              )}

              {state.status === "error" && (
                <div className="notice notice-error why-error" role="alert">
                  <p className="notice-title">{state.error?.message || "The explanation is not available."}</p>
                  {state.error?.detail && <p className="notice-detail">{String(state.error.detail)}</p>}
                </div>
              )}

              {mismatch && (
                <div className="notice why-error" role="status">
                  <p className="notice-title">The drawing and the model disagree about the atoms of this molecule, so the colours are hidden.</p>
                </div>
              )}

              {picked && !mismatch && (
                <>
                  <p className="why-key">
                    <span className="why-key-up">Magenta</span> pushes the number up ({words.up}). <span className="why-key-down">Green</span> pulls it down ({words.down}). A full-size halo is{" "}
                    {formatSigned(scale, words.digits)} {words.unit}. Hover or tap an atom for its number.
                  </p>

                  <Ladder atoms={data.atoms} shares={picked.contributions} scale={scale} words={words} hover={hover} onHover={onHover} />

                  <dl className="why-sum">
                    <div>
                      <dt>Start</dt>
                      <dd className="num">{signed(picked.baseline, words.digits)}</dd>
                    </div>
                    <div>
                      <dt>Atoms add</dt>
                      <dd className="num">{signed(sum, words.digits)}</dd>
                    </div>
                    <div>
                      <dt>Answer</dt>
                      <dd className="num">
                        {signed(picked.value, words.digits)} <span className="why-unit">{words.unit}</span>
                      </dd>
                    </div>
                  </dl>

                  <details className="why-details">
                    <summary>How these numbers are worked out</summary>
                    <p>
                      The network describes each atom and bond with a few dozen numbers. To split an answer between atoms, those numbers are scaled up from nothing to their real values in 64 steps, and each atom, with
                      half of every bond it touches, collects the change in the answer it was responsible for. This is called integrated gradients. The start is the network&rsquo;s answer for a molecule with no
                      atoms; it has no chemical meaning, only the changes do.
                    </p>
                    <p className="why-caution">
                      The colours show what the model reacts to. They are not proof of what the atom does in the real molecule. The{" "}
                      <Link to="/audit#highlights">Audit page</Link> shows how they were checked.
                    </p>
                  </details>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
