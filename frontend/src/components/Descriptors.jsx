import { formatSigned } from "../lib/properties";

const CELLS = [
  { key: "clogp", label: "Crippen logP", format: (v) => formatSigned(v, 2) },
  { key: "tpsa", label: "TPSA, \u00c5\u00b2", format: (v) => v.toFixed(1) },
  { key: "hbd", label: "H-bond donors", format: (v) => String(v) },
  { key: "hba", label: "H-bond acceptors", format: (v) => String(v) },
  { key: "rotatable", label: "Rotatable bonds", format: (v) => String(v) },
  { key: "rings", label: "Rings", format: (v) => String(v) },
  { key: "heavy", label: "Heavy atoms", format: (v) => String(v) },
  { key: "fsp3", label: "Fraction sp3 carbon", format: (v) => v.toFixed(2) }
];

// Facts RDKit calculates from the structure. Shown apart from the model's predictions on purpose.
export default function Descriptors({ analysis }) {
  const d = analysis?.valid ? analysis.descriptors : null;
  return (
    <div className="descriptors">
      <dl>
        {CELLS.map((cell) => (
          <div key={cell.key} className="descriptor">
            <dt>{cell.label}</dt>
            <dd className="num">{d ? cell.format(d[cell.key]) : "\u2014"}</dd>
          </div>
        ))}
      </dl>
      <p>Calculated by RDKit from the structure. These are not model predictions.</p>
    </div>
  );
}
