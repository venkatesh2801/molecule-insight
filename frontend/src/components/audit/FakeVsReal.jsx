import { useEffect, useMemo, useState } from "react";
import { analyse, loadRDKit } from "../../lib/rdkit";
import { predict } from "../../lib/api";
import { LEGACY_SOURCE, legacyPredict } from "../../lib/legacy";
import { formatSigned } from "../../lib/properties";
import examples from "../../data/examples.json";

const PRESETS = [
  { label: "Ethanol", smiles: "CCO" },
  { label: "Benzene", smiles: "c1ccccc1" },
  { label: "Glucose", smiles: "OC[C@H]1OC(O)[C@H](O)[C@@H](O)[C@@H]1O" },
  { label: "Dodecane", smiles: "CCCCCCCCCCCC" },
  { label: "hello", smiles: "hello" }
];

const ROWS = [
  { key: "solubility", label: "Solubility", unit: "log mol/L", digits: 2, old: (o) => o.solubility, real: (r) => r.solubility },
  { key: "logP", label: "Lipophilicity", unit: "logD", digits: 2, old: (o) => o.logP, real: (r) => r.logP },
  { key: "hydration_energy", label: "Hydration energy", unit: "kcal/mol", digits: 1, old: (o) => o.hydration_energy, real: (r) => r.hydration_energy },
  { key: "ar", label: "Androgen receptor score", unit: "0 to 1", digits: 2, old: (o) => o.nrAr, real: (r) => r.toxicity["NR-AR"].probability },
  { key: "mmp", label: "Mitochondrial membrane score", unit: "0 to 1", digits: 2, old: (o) => o.srMmp, real: (r) => r.toxicity["SR-MMP"].probability }
];

export default function FakeVsReal() {
  const [text, setText] = useState("CCO");
  const [engine, setEngine] = useState(null);
  const [real, setReal] = useState({ state: "idle" });

  useEffect(() => {
    let alive = true;
    loadRDKit().then((e) => alive && setEngine(e));
    return () => {
      alive = false;
    };
  }, []);

  const line = text.trim();
  const analysis = engine && line ? analyse(engine, line) : null;
  const checked = Boolean(analysis);
  const valid = Boolean(analysis?.valid);
  const old = useMemo(() => (line ? legacyPredict(line) : null), [line]);

  useEffect(() => {
    if (!valid) {
      setReal({ state: checked ? "invalid" : "idle" });
      return undefined;
    }
    let alive = true;
    const id = setTimeout(async () => {
      setReal({ state: "loading" });
      try {
        const data = await predict([line]);
        if (alive) setReal({ state: "live", result: data[line] });
      } catch (error) {
        if (!alive) return;
        const saved = examples.molecules.find((m) => analyse(engine, m.smiles).canonical === analysis.canonical);
        setReal(saved ? { state: "saved", result: saved.prediction } : { state: "offline", message: error.message });
      }
    }, 220);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [line, valid, checked]); // eslint-disable-line react-hooks/exhaustive-deps

  const result = real.result;
  const cellReal = (row) => {
    if (real.state === "invalid") return <span className="fv-none">No answer</span>;
    if (result) return <b className="num">{formatSigned(row.real(result), row.digits)}</b>;
    if (real.state === "loading") return <span className="fv-none">&hellip;</span>;
    return <span className="fv-none">Not available</span>;
  };

  let note = "";
  if (real.state === "invalid") note = "RDKit cannot read this as a molecule, so the trained model gives no answer. The old fallback answered anyway.";
  else if (real.state === "saved") note = `Service offline. Showing saved model output from ${examples.generated}.`;
  else if (real.state === "offline") note = `${real.message} Start the API to see the trained model's answer.`;
  else if (real.state === "live") note = "Trained model: the four Chemprop networks, run just now.";

  return (
    <div className="fv">
      <div className="fv-input">
        <label htmlFor="fv-text">Type anything</label>
        <input id="fv-text" className="smiles-input fv-field" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} autoComplete="off" autoCapitalize="off" />
        <div className="chips" role="group" aria-label="Examples">
          {PRESETS.map((p) => (
            <button key={p.label} type="button" className="chip" onClick={() => setText(p.smiles)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <table className="fv-table">
        <thead>
          <tr>
            <th scope="col">Property</th>
            <th scope="col" className="fv-old">
              Old fallback
            </th>
            <th scope="col" className="fv-new">
              Trained model
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.key}>
              <th scope="row">
                {row.label}
                <span>{row.unit}</span>
              </th>
              <td className="fv-old num">{old ? <b>{formatSigned(row.old(old), row.digits)}</b> : <span className="fv-none">&mdash;</span>}</td>
              <td className="fv-new num">{cellReal(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="fv-note" role="status">
        {note || "\u00a0"}
      </p>

      <details className="fv-code">
        <summary>The original fallback, in full</summary>
        <pre>
          <code>{LEGACY_SOURCE}</code>
        </pre>
        <p>
          <code>text</code> is the string you typed. Nothing else about the molecule is used.
        </p>
      </details>
    </div>
  );
}
