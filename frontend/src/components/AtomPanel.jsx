import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import Ladder from "./Ladder";
import Switch from "./Switch";
import { WHY_WORDS, formatSigned } from "../lib/properties";
import { pickShares, scaleFor, signed } from "../lib/explain";

// The atoms behind the selected answer: a key, the biggest contributors, and how they add up.
export default function AtomPanel({ state, choice, on, onToggle, hover, onHover, mismatch }) {
  const data = state.data;
  const picked = pickShares(data, choice);
  const words = WHY_WORDS[choice.output];
  const scale = scaleFor(choice.output);
  const sum = picked ? picked.contributions.reduce((total, share) => total + share, 0) : 0;

  return (
    <section className="atoms" aria-labelledby="atoms-title">
      <div className="atoms-head">
        <h2 id="atoms-title">Atoms behind it</h2>
        <Switch checked={on} onChange={onToggle}>
          Colour atoms
        </Switch>
      </div>

      <AnimatePresence initial={false}>
        {on && (
          <motion.div className="atoms-body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.26, ease: [0.22, 0.7, 0.2, 1] }}>
            <div className="atoms-inner">
              {state.status === "loading" && (
                <div className="atoms-wait" role="status">
                  <span />
                  <span />
                  <span />
                  <span className="sr-only">Working out which atoms matter</span>
                </div>
              )}

              {state.status === "error" && (
                <div className="notice notice-error" role="alert">
                  <p className="notice-title">{state.error?.message || "The explanation is not available."}</p>
                  {state.error?.detail && <p className="notice-detail">{String(state.error.detail)}</p>}
                </div>
              )}

              {mismatch && (
                <div className="notice" role="status">
                  <p className="notice-title">The drawing and the model disagree about the atoms, so the colours are hidden.</p>
                </div>
              )}

              {picked && !mismatch && (
                <>
                  <p className="atoms-key">
                    <span className="key-up">Orange</span> raises the {words.name}, <span className="key-down">teal</span> lowers it. Full size is {formatSigned(scale, words.digits)} {words.unit}.
                  </p>
                  <Ladder atoms={data.atoms} shares={picked.contributions} scale={scale} words={words} hover={hover} onHover={onHover} />
                  <dl className="atoms-sum">
                    <div>
                      <dt>Start</dt>
                      <dd className="num">{signed(picked.baseline, words.digits)}</dd>
                    </div>
                    <div>
                      <dt>Atoms</dt>
                      <dd className="num">{signed(sum, words.digits)}</dd>
                    </div>
                    <div>
                      <dt>Answer</dt>
                      <dd className="num">{signed(picked.value, words.digits)}</dd>
                    </div>
                  </dl>
                  <details className="atoms-how">
                    <summary>How it is worked out</summary>
                    <p>
                      Integrated gradients: the network&rsquo;s inputs are scaled up from nothing in 64 steps, and each atom, with half of every bond it touches, collects the change in the answer it caused. The start is the
                      answer for a molecule with no atoms.
                    </p>
                    <p>
                      The colours show what the model reacts to, not proof of what the atom does. <Link to="/audit#highlights">How they were checked</Link>.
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
