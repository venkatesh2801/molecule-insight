import { PROPERTY_ORDER, PROPERTIES, formatValue } from "../lib/properties";
import { thumbnail } from "../lib/rdkit";

export default function CompareTable({ lines, results, analyses, names, selected, onSelect, engine }) {
  const rows = lines.map((line, i) => ({ line, i, result: results[line] })).filter((r) => r.result);
  return (
    <section className="compare" aria-labelledby="compare-title">
      <h2 id="compare-title">Side by side</h2>
      <div className="compare-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Molecule</th>
              {PROPERTY_ORDER.map((key) => (
                <th key={key} scope="col" className="num">
                  {PROPERTIES[key].title}
                  <span className="compare-unit">{PROPERTIES[key].unit}</span>
                </th>
              ))}
              <th scope="col" className="num">
                Assays flagged
                <span className="compare-unit">of 12</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ line, i, result }) => (
              <tr key={`${line}-${i}`} className={i === selected ? "is-selected" : ""}>
                <th scope="row">
                  <button type="button" className="compare-pick" onClick={() => onSelect(i)}>
                    {engine && analyses[i]?.valid && <span className="compare-thumb" dangerouslySetInnerHTML={{ __html: thumbnail(engine, line) }} />}
                    <span>{names[i]}</span>
                  </button>
                </th>
                {PROPERTY_ORDER.map((key) => (
                  <td key={key} className="num">
                    {formatValue(key, result[key])}
                  </td>
                ))}
                <td className="num">{Object.values(result.toxicity).filter((t) => t.toxic).length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
