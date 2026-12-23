import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import MoleculeStage from "../components/MoleculeStage";
import AnswerList from "../components/AnswerList";
import AtomPanel from "../components/AtomPanel";
import Descriptors from "../components/Descriptors";
import CompareTable from "../components/CompareTable";
import { ApiError, predict } from "../lib/api";
import { useExplanation } from "../lib/useExplanation";
import { analyse, loadRDKit, readable, thumbnail } from "../lib/rdkit";
import { PROPERTIES, WHY_WORDS } from "../lib/properties";
import { pickShares, scaleFor, topAssay } from "../lib/explain";
import { replaceLine, swapOptions } from "../lib/swap";
import examples from "../data/examples.json";

const DEFAULT_SMILES = "CC(C)(c1ccc(O)cc1)c1ccc(O)cc1";
const CHIPS = ["Ethanol", "Aspirin", "Caffeine", "Paracetamol", "Glucose", "Bisphenol A", "DDT", "Testosterone"];
const NO_EDITS = { history: [], before: null };

const splitLines = (text) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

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

// The number the page is currently explaining, from one prediction result.
const valueOf = (result, choice) => (!result ? null : choice.output === "toxicity" ? result.toxicity?.[choice.assay]?.probability ?? null : result[choice.output] ?? null);

// A textarea that is as tall as its text, wrapped lines included. The width changes on a phone, so it is measured again then.
function useAutoHeight(ref, value) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const fit = () => {
      node.style.height = "auto";
      node.style.height = `${node.scrollHeight}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, value]);
}

export default function PredictPage() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(() => params.get("smiles") || DEFAULT_SMILES);
  const [shown, setShown] = useState(text);
  const [engine, setEngine] = useState(null);
  const [selected, setSelected] = useState(0);
  const [why, setWhy] = useState({ on: true, choice: { output: "solubility", assay: null }, hover: null });
  const [run, setRun] = useState({ status: "idle", results: {}, source: "live", error: null });
  const [edits, setEdits] = useState(NO_EDITS);
  const [menu, setMenu] = useState({ atom: null, focus: false });
  const [whatIf, setWhatIf] = useState({});
  const [swapping, setSwapping] = useState(false);
  const sequence = useRef(0);
  const fieldRef = useRef(null);
  useAutoHeight(fieldRef, text);
  const booted = useRef(false);
  const lastResult = useRef(null);
  const lastWhy = useRef(null);

  useEffect(() => {
    let alive = true;
    loadRDKit()
      .then((rdkit) => alive && setEngine(rdkit))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const id = setTimeout(() => setShown(text), 140);
    return () => clearTimeout(id);
  }, [text]);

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
    if (edits.history.length && i === index) return "Edited molecule";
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
        setSwapping(false);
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

  const startOver = (next) => {
    setEdits(NO_EDITS);
    setMenu({ atom: null, focus: false });
    setSwapping(false);
    setText(next);
  };

  const onKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      setShown(text);
      submit(text);
    }
  };

  const pick = (name) => {
    const molecule = examples.molecules.find((m) => m.name === name);
    startOver(molecule.smiles);
    setShown(molecule.smiles);
    setSelected(0);
    submit(molecule.smiles);
  };

  const line = lines[index];
  const result = line ? run.results[line] : undefined;
  const pending = run.status === "loading";
  if (result) lastResult.current = result;
  const shownResult = result ?? (swapping ? lastResult.current : null);

  // ---- which atoms moved the answer ------------------------------------------------------------------------------
  // Asked of the API for the molecule on show, or read from the saved examples when offline. A saved explanation lists
  // atoms in the order of the SMILES it was made from, so it is used only for that exact string.
  const savedExample = run.source === "saved" && analysis?.valid ? savedByCanonical.get(analysis.canonical) : null;
  const savedExplanation = savedExample && savedExample.smiles === line ? savedExample.explanation ?? null : null;
  const explanation = useExplanation(line, why.on && run.status === "done" && Boolean(result) && Boolean(analysis?.valid), savedExplanation);
  const explained = explanation.data;
  const mismatch = Boolean(explained && analysis?.valid && (explained.atoms.length !== analysis.symbols.length || explained.atoms.some((symbol, i) => symbol !== analysis.symbols[i])));
  const choice = { ...why.choice, assay: why.choice.assay ?? topAssay(explained) };
  const picked = explained && !mismatch ? pickShares(explained, choice) : null;
  const words = WHY_WORDS[choice.output];

  // While an atom has just been swapped, the halos keep the old molecule's numbers until the new ones arrive, then ease to them.
  const fresh = why.on && picked ? { shares: picked.contributions, scale: scaleFor(choice.output), words } : null;
  useEffect(() => {
    if (fresh) lastWhy.current = fresh;
  });
  const carried = !fresh && why.on && swapping && analysis?.valid && lastWhy.current?.shares.length === analysis.skeleton.n ? lastWhy.current : null;
  const onHover = useCallback((atom) => setWhy((current) => (current.hover === atom ? current : { ...current, hover: atom })), []);
  const stageWhy = fresh || carried ? { ...(fresh || carried), hover: why.hover, onHover } : null;

  useEffect(() => {
    if (!swapping) return undefined;
    const done = result && explanation.smiles === line && (explanation.status === "done" || explanation.status === "error");
    if (done) {
      setSwapping(false);
      return undefined;
    }
    const id = setTimeout(() => setSwapping(false), 4000);
    return () => clearTimeout(id);
  }, [swapping, result, explanation.status, explanation.smiles, line]);

  // ---- swapping an atom ------------------------------------------------------------------------------------------
  const live = run.status !== "error" && run.source === "live" && Boolean(engine);
  const options = useMemo(
    () => (engine && live && analysis?.valid && menu.atom != null && line ? swapOptions(line, menu.atom, (s) => readable(engine, s)) : null),
    [engine, live, analysis, menu.atom, line]
  );

  // What each swap would do, asked in one request when the menu opens.
  useEffect(() => {
    setWhatIf({});
    if (!options || !result) return undefined;
    const list = options.filter((o) => o.valid && !o.current).map((o) => o.smiles);
    if (!list.length) return undefined;
    let alive = true;
    predict(list)
      .then((data) => alive && setWhatIf(data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [options, result]);

  const deltas = useMemo(() => {
    const out = {};
    const base = valueOf(result, choice);
    if (base == null || !options) return out;
    for (const option of options) {
      const value = valueOf(whatIf[option.smiles], choice);
      if (value != null) out[option.element] = value - base;
    }
    return out;
  }, [options, whatIf, result, choice.output, choice.assay]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (next, nextEdits) => {
    setMenu({ atom: null, focus: false });
    setText(next);
    setShown(next);
    setSwapping(true);
    setEdits(nextEdits);
    submit(next);
  };

  const pickSwap = (option) => commit(replaceLine(text, index, option.smiles), { history: [...edits.history, text], before: shownResult });
  const undo = () => {
    if (edits.history.length) commit(edits.history[edits.history.length - 1], { history: edits.history.slice(0, -1), before: shownResult });
  };
  const reset = () => {
    if (edits.history.length) commit(edits.history[0], { history: [], before: shownResult });
  };

  const swap =
    analysis?.valid && run.status !== "idle"
      ? {
          atom: menu.atom,
          focus: menu.focus,
          options,
          deltas,
          digits: choice.output === "toxicity" ? 2 : PROPERTIES[choice.output].digits,
          note: `Change in ${choice.output === "toxicity" ? "assay score" : words.name}`,
          message: live ? "Atoms in square brackets are edited in the SMILES box." : "Swapping needs the prediction service.",
          onOpen: (atom, fromKeyboard) => setMenu((current) => (current.atom === atom && !fromKeyboard ? { atom: null, focus: false } : { atom, focus: fromKeyboard })),
          onClose: () => setMenu({ atom: null, focus: false }),
          onPick: pickSwap
        }
      : null;

  const loading = useDelayedFlag(pending, 180);
  const unreadable = analyses.filter((a) => !a.valid).length;

  let fieldNote = "";
  if (engine && lines.length) {
    if (unreadable === 0) fieldNote = lines.length > 1 ? `${lines.length} structures read.` : "Valid structure.";
    else if (lines.length === 1) fieldNote = "RDKit cannot read this. Check brackets, ring numbers and valence.";
    else fieldNote = `${unreadable} of ${lines.length} lines cannot be read and will be skipped.`;
  }

  const answered = lines.filter((l) => run.results[l]).length;
  const showAtoms = Boolean(shownResult) && analysis?.valid;

  return (
    <div className="page predict">
      <header className="intro">
        <h1>Four properties from one SMILES string.</h1>
      </header>

      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          setShown(text);
          submit(text);
        }}
      >
        <div className={`composer-field ${unreadable ? "is-warning" : ""}`}>
          <label htmlFor="smiles">SMILES</label>
          <textarea
            id="smiles"
            className="smiles-input"
            ref={fieldRef}
            value={text}
            rows={1}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            aria-describedby="smiles-note"
            onChange={(event) => {
              setEdits(NO_EDITS);
              setMenu({ atom: null, focus: false });
              setText(event.target.value);
            }}
            onKeyDown={onKeyDown}
          />
          <button type="submit" className="button-primary" disabled={!engine || pending || !lines.length}>
            {loading ? "Predicting" : "Predict"}
          </button>
        </div>
        <div className="composer-foot">
          <div className="chips" role="group" aria-label="Example molecules">
            {CHIPS.map((name) => (
              <button key={name} type="button" className="chip" onClick={() => pick(name)}>
                {name}
              </button>
            ))}
          </div>
          <p id="smiles-note" className={`composer-note ${unreadable ? "is-warning" : ""}`} aria-live="polite">
            {fieldNote || "\u00a0"}
          </p>
        </div>
      </form>

      <AnimatePresence>{run.status === "error" && <ErrorNotice key="error" error={run.error} />}</AnimatePresence>
      <AnimatePresence>
        {run.status === "done" && run.source === "saved" && (
          <motion.div className="notice notice-saved" role="status" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <p className="notice-title">Saved model output from {formatDate(examples.generated)}.</p>
            <p>
              The prediction service is not running. Start it with <code>python main/app.py</code> for live answers and for swapping atoms.
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="bench">
        <div className="bench-stage">
          <MoleculeStage
            analysis={analysis}
            engineReady={Boolean(engine)}
            hasText={Boolean(lines.length)}
            name={nameOf(index)}
            why={stageWhy}
            swap={swap}
            edit={{ edited: edits.history.length > 0, onUndo: undo, onReset: reset }}
          />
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

        <div className="bench-side">
          <AnswerList result={shownResult} previous={edits.before} loading={loading} choice={choice} onChoice={(next) => setWhy((current) => ({ ...current, choice: next, hover: null }))} />
          {showAtoms && (
            <AtomPanel
              state={explanation}
              choice={choice}
              on={why.on}
              onToggle={(on) => setWhy((current) => ({ ...current, on, hover: null }))}
              hover={why.hover}
              onHover={onHover}
              mismatch={mismatch}
            />
          )}
          <Descriptors analysis={analysis} />
        </div>
      </div>

      {answered > 1 && <CompareTable lines={lines} results={run.results} analyses={analyses} names={lines.map((_, i) => nameOf(i))} selected={index} onSelect={setSelected} engine={engine} />}
    </div>
  );
}
