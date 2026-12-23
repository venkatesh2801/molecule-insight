import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import MoleculePlate from "../components/MoleculePlate";
import Readout from "../components/Readout";
import ToxList from "../components/ToxList";
import Descriptors from "../components/Descriptors";
import CompareTable from "../components/CompareTable";
import WhyPanel, { pickShares, scaleFor, topAssay } from "../components/WhyPanel";
import { ApiError, predict } from "../lib/api";
import { useExplanation } from "../lib/useExplanation";
import { analyse, loadRDKit, thumbnail } from "../lib/rdkit";
import { PROPERTY_ORDER, WHY_WORDS } from "../lib/properties";
import examples from "../data/examples.json";

const DEFAULT_SMILES = "CC(C)(c1ccc(O)cc1)c1ccc(O)cc1";
const CHIPS = ["Ethanol", "Aspirin", "Caffeine", "Paracetamol", "Glucose", "Bisphenol A", "DDT", "Testosterone"];

const splitLines = (text) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

function useDebounced(value, delay) {
  const [state, setState] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setState(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return state;
}

// True only once `flag` has been true for `delay` ms, so fast answers do not flash a loading state.
function useDelayedFlag(flag, delay) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!flag) {
      setOn(false);
      return undefined;
    }
    const id = setTimeout(() => setOn(true), delay);
    return () => clearTimeout(id);
  }, [flag, delay]);
  return on;
}

function formatDate(iso) {
  const date = new Date(`${iso}T00:00:00`);
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function ErrorNotice({ error }) {
  const offline = error?.code === "offline";
  const node = useRef(null);
  useEffect(() => {
    node.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  return (
    <motion.div ref={node} role="alert" className="notice notice-error" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
      <p className="notice-title">{error?.message || "Something went wrong."}</p>
      {offline ? (
        <p>
          Start the API from the project folder with <code>python main/app.py</code>, then press Predict again. The dev server forwards <code>/api</code> to port 8001.
        </p>
      ) : (
        error?.detail && <p className="notice-detail">{String(error.detail)}</p>
      )}
    </motion.div>
  );
}

export default function PredictPage() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(() => params.get("smiles") || DEFAULT_SMILES);
  const [engine, setEngine] = useState(null);
  const [selected, setSelected] = useState(0);
  const [why, setWhy] = useState({ on: true, choice: { output: "solubility", assay: null }, hover: null });
  const [run, setRun] = useState({ status: "idle", results: {}, source: "live", error: null });
  const sequence = useRef(0);
  const booted = useRef(false);
  const textarea = useRef(null);
  const plateRef = useRef(null);

  useEffect(() => {
    let alive = true;
    loadRDKit()
      .then((rdkit) => alive && setEngine(rdkit))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const shown = useDebounced(text, 140);
  const lines = useMemo(() => splitLines(shown), [shown]);
  const analyses = useMemo(() => (engine ? lines.map((line) => analyse(engine, line)) : []), [engine, lines]);
  const index = Math.min(selected, Math.max(lines.length - 1, 0));
  const analysis = analyses[index];

  const savedByCanonical = useMemo(() => {
    const map = new Map();
    if (!engine) return map;
    for (const molecule of examples.molecules) {
      const a = analyse(engine, molecule.smiles);
      if (a.valid) map.set(a.canonical, molecule);
    }
    return map;
  }, [engine]);

  const nameOf = (i) => {
    const a = analyses[i];
    const known = a?.valid ? savedByCanonical.get(a.canonical) : null;
    if (known) return known.name;
    return lines.length > 1 ? `Molecule ${i + 1}` : "Your molecule";
  };

  const submit = useCallback(
    async (raw) => {
      const list = splitLines(raw);
      if (!list.length || !engine) return;
      const valid = list.filter((line) => analyse(engine, line).valid);
      if (!valid.length) {
        setRun({ status: "error", results: {}, source: "live", error: new ApiError("None of these structures can be read.", { code: "invalid" }) });
        return;
      }
      const ticket = ++sequence.current;
      setRun((previous) => ({ ...previous, status: "loading", error: null }));
      try {
        const data = await predict(valid);
        if (ticket !== sequence.current) return;
        setRun({ status: "done", results: data, source: "live", error: null });
        if (valid.length === 1) setParams({ smiles: valid[0] }, { replace: true });
      } catch (error) {
        if (ticket !== sequence.current) return;
        if (error.code === "offline") {
          const saved = {};
          for (const line of valid) {
            const known = savedByCanonical.get(analyse(engine, line).canonical);
            if (known) saved[line] = known.prediction;
          }
          if (Object.keys(saved).length === valid.length) {
            setRun({ status: "done", results: saved, source: "saved", error: null });
            return;
          }
        }
        setRun({ status: "error", results: {}, source: "live", error });
      }
    },
    [engine, savedByCanonical, setParams]
  );

  // Show an answer on first load, so the page opens populated.
  useEffect(() => {
    if (!engine || booted.current) return;
    booted.current = true;
    submit(text);
  }, [engine, submit, text]);

  const onKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit(text);
    }
  };

  const pick = (name) => {
    const molecule = examples.molecules.find((m) => m.name === name);
    setText(molecule.smiles);
    setSelected(0);
    submit(molecule.smiles);
  };

  // From a result card: switch the molecule plate to that property and bring it into view.
  const showWhy = useCallback((choice) => {
    setWhy((current) => ({ ...current, on: true, choice, hover: null }));
    requestAnimationFrame(() => plateRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }, []);

  const line = lines[index];
  const result = line ? run.results[line] : undefined;
  const pending = run.status === "loading";

  // Which atoms moved the answer: asked of the API for the molecule on show, or read from the saved examples when offline.
  // A saved explanation lists atoms in the order of the SMILES it was made from, so it is used only for that exact string.
  const savedExample = run.source === "saved" && analysis?.valid ? savedByCanonical.get(analysis.canonical) : null;
  const savedExplanation = savedExample && savedExample.smiles === line ? savedExample.explanation ?? null : null;
  const explanation = useExplanation(line, why.on && run.status === "done" && Boolean(result) && Boolean(analysis?.valid), savedExplanation);
  const explained = explanation.data;
  const mismatch = Boolean(explained && analysis?.valid && (explained.atoms.length !== analysis.symbols.length || explained.atoms.some((symbol, i) => symbol !== analysis.symbols[i])));
  const choice = { ...why.choice, assay: why.choice.assay ?? topAssay(explained) };
  const picked = explained && !mismatch ? pickShares(explained, choice) : null;
  const plateWhy =
    why.on && picked
      ? {
          shares: picked.contributions,
          scale: scaleFor(choice.output),
          words: WHY_WORDS[choice.output],
          hover: why.hover,
          onHover: (atom) => setWhy((current) => ({ ...current, hover: atom }))
        }
      : null;
  const loading = useDelayedFlag(pending, 180);
  const unreadable = analyses.filter((a) => !a.valid).length;

  let fieldNote = "";
  if (engine && lines.length) {
    if (unreadable === 0) fieldNote = lines.length > 1 ? `${lines.length} structures read.` : "RDKit reads this structure.";
    else if (lines.length === 1) fieldNote = "RDKit cannot read this. Check brackets, ring numbers and valence.";
    else fieldNote = `${unreadable} of ${lines.length} lines cannot be read and will be skipped.`;
  }

  const answered = lines.filter((l) => run.results[l]).length;

  return (
    <div className="page predict">
      <section className="hero">
        <div className="hero-copy">
          <h1>Four properties from one SMILES string.</h1>
          <p className="prose lede">
            Type a molecule and a graph neural network predicts how well it dissolves in water, how strongly it prefers fat to water, its hydration energy and a score for each of 12 toxicity assays. Every answer
            is placed on the measured data the model learned from, next to its typical error.
          </p>

          <form
            className="composer"
            onSubmit={(event) => {
              event.preventDefault();
              submit(text);
            }}
          >
            <div className="composer-label">
              <label htmlFor="smiles">SMILES</label>
              <span id="smiles-hint">Enter predicts. Shift+Enter starts another molecule.</span>
            </div>
            <textarea
              id="smiles"
              ref={textarea}
              className="smiles-input"
              value={text}
              rows={Math.min(5, Math.max(2, text.split("\n").length))}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              aria-describedby="smiles-hint smiles-note"
              onChange={(event) => setText(event.target.value)}
              onKeyDown={onKeyDown}
            />
            <p id="smiles-note" className={`composer-note ${unreadable ? "is-warning" : ""}`} aria-live="polite">
              {fieldNote || "\u00a0"}
            </p>

            <div className="composer-actions">
              <button type="submit" className="button-primary" disabled={!engine || pending || !lines.length}>
                {loading ? "Predicting" : "Predict"}
              </button>
              <div className="chips" role="group" aria-label="Example molecules">
                {CHIPS.map((name) => (
                  <button key={name} type="button" className="chip" onClick={() => pick(name)}>
                    {name}
                  </button>
                ))}
              </div>
            </div>
          </form>

          <AnimatePresence>{run.status === "error" && <ErrorNotice key="error" error={run.error} />}</AnimatePresence>
          <AnimatePresence>
            {run.status === "done" && run.source === "saved" && (
              <motion.div className="notice notice-saved" role="status" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                <p className="notice-title">Showing saved model output from {formatDate(examples.generated)}.</p>
                <p>The prediction service is not running, so this example was not computed just now. Start it with <code>python main/app.py</code> for live answers.</p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="hero-plate">
          <div ref={plateRef}>
            <MoleculePlate analysis={analysis} engineReady={Boolean(engine)} name={nameOf(index)} hasText={Boolean(lines.length)} loading={loading} why={plateWhy} />
          </div>
          {result && analysis?.valid && (
            <WhyPanel
              state={explanation}
              choice={choice}
              onChoice={(next) => setWhy((current) => ({ ...current, choice: next, hover: null }))}
              on={why.on}
              onToggle={(on) => setWhy((current) => ({ ...current, on, hover: null }))}
              hover={why.hover}
              onHover={(atom) => setWhy((current) => ({ ...current, hover: atom }))}
              mismatch={mismatch}
            />
          )}
          <Descriptors analysis={analysis} />
          {lines.length > 1 && (
            <ul className="thumbs" aria-label="Molecules in the input">
              {lines.map((l, i) => (
                <li key={`${l}-${i}`}>
                  <button type="button" className={`thumb ${i === index ? "is-selected" : ""}`} aria-pressed={i === index} onClick={() => setSelected(i)} title={l}>
                    {engine && analyses[i]?.valid ? <span className="thumb-art" dangerouslySetInnerHTML={{ __html: thumbnail(engine, l) }} /> : <span className="thumb-art thumb-bad">?</span>}
                    <span className="thumb-name">{nameOf(i)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <div className="readouts">
        {PROPERTY_ORDER.map((key) => (
          <Readout key={key} propKey={key} value={result ? result[key] : null} loading={loading} onExplain={result ? () => showWhy({ output: key, assay: why.choice.assay }) : undefined} />
        ))}
        <ToxList toxicity={result ? result.toxicity : null} loading={loading} onExplain={result ? (assay) => showWhy({ output: "toxicity", assay }) : undefined} />
      </div>

      {answered > 1 && <CompareTable lines={lines} results={run.results} analyses={analyses} names={lines.map((_, i) => nameOf(i))} selected={index} onSelect={setSelected} engine={engine} />}
    </div>
  );
}
