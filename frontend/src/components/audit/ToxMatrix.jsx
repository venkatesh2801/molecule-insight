import { useMemo, useState } from "react";
import { useWidth } from "../../lib/useMeasure";
import Switch from "../Switch";
import audit from "../../data/audit.json";
import { toxicity } from "../../lib/properties";

const { grid, missing, n_total: nTotal } = audit.tox21;
const ASSAYS = toxicity.assays;
const COLS = grid["NR-AR"].length;
const ROW_H = 15;
const GAP = 2;
const LABEL_W = 0; // labels are HTML

export default function ToxMatrix() {
  const [real, setReal] = useState(true);
  const [ref, width] = useWidth(720);
  const cell = Math.max(1.2, (width - LABEL_W) / COLS);

  const rows = useMemo(
    () =>
      ASSAYS.map((a) => ({
        id: a.id,
        label: a.label,
        short: a.id.replace(/^(NR|SR)-/, ""),
        cells: grid[a.id],
        missing: missing[a.id]
      })),
    []
  );

  const lo = Math.min(...rows.map((r) => r.missing));
  const hi = Math.max(...rows.map((r) => r.missing));

  return (
    <div className="matrix">
      <div className="matrix-controls">
        <Switch checked={real} onChange={setReal}>
          Show untested compounds
        </Switch>
        <p className="matrix-total num">
          {real ? (
            <>
              {(lo * 100).toFixed(1)}% to {(hi * 100).toFixed(1)}% of results are missing, per assay
            </>
          ) : (
            <>0% missing, as the old pipeline saw it</>
          )}
        </p>
      </div>

      <div className="matrix-body">
        <ul className="matrix-labels" aria-hidden="true">
          {rows.map((r) => (
            <li key={r.id} style={{ height: ROW_H + GAP }}>
              <span className="matrix-name">{r.label}</span>
              <span className="matrix-short">{r.short}</span>
              <span className={`matrix-missing num ${real ? "" : "is-zero"}`}>{real ? `${(r.missing * 100).toFixed(1)}%` : "0%"}</span>
            </li>
          ))}
        </ul>
        <div className="matrix-plot" ref={ref}>
          <svg width={width} height={rows.length * (ROW_H + GAP)} role="img" aria-label={`Twelve toxicity assays by ${COLS} compounds. ${real ? "Untested results are shown in amber." : "Untested results are counted as inactive."}`}>
            {rows.map((r, ri) =>
              r.cells.map((v, ci) => {
                const state = v === 2 ? (real ? "untested" : "inactive") : v === 1 ? "active" : "inactive";
                return (
                  <rect
                    key={`${ri}-${ci}`}
                    className={`mx-cell mx-${state}`}
                    x={ci * cell}
                    y={ri * (ROW_H + GAP)}
                    width={Math.max(0.8, cell - 0.7)}
                    height={ROW_H}
                    style={v === 2 ? { transitionDelay: `${ci * 2}ms` } : undefined}
                  />
                );
              })
            )}
          </svg>
        </div>
      </div>

      <ul className="matrix-legend">
        <li>
          <i className="mx-key mx-inactive" aria-hidden="true" />
          Inactive
        </li>
        <li>
          <i className="mx-key mx-active" aria-hidden="true" />
          Active
        </li>
        <li>
          <i className="mx-key mx-untested" aria-hidden="true" />
          Not tested for this assay
        </li>
      </ul>
      <p className="matrix-note">
        Each column is one compound, {COLS} drawn at random from the {nTotal.toLocaleString("en-US")} in Tox21. The percentages count all {nTotal.toLocaleString("en-US")}.
      </p>
    </div>
  );
}
