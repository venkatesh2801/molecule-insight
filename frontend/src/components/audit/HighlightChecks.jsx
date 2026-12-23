import { useMemo, useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import { scaleLinear } from "d3-scale";
import { useWidth } from "../../lib/useMeasure";
import explain from "../../data/explain.json";

const OUTPUTS = [
  { key: "solubility", label: "Solubility" },
  { key: "logP", label: "Lipophilicity" },
  { key: "hydration_energy", label: "Hydration energy" },
  { key: "toxicity", label: "Toxicity, 12 assays" }
];

// Four rankings of a molecule's atoms are compared. The first two should agree with the highlights, the last two
// are controls that must not.
const LANES = [
  { key: "rho_removal", glyph: "dot", short: "Highlights against deleting each atom" },
  { key: "rho_other_seeds", glyph: "diamond", short: "Highlights of models retrained with other seeds" },
  { key: "rho_removal_shuffled", glyph: "ring", short: "Control: the same highlights, shuffled inside each molecule" },
  { key: "rho_reinit_abs", glyph: "square", short: "Control: sizes of the highlights of a network that was never trained" }
];

const LANE_H = 17;
const TOP = 10;
const DOMAIN = [-0.3, 1];

// Every mark is drawn around x = 0 and slid into place, so no shape depends on a CSS transform origin.
function Glyph({ kind, x, y, transition }) {
  const s = 6.5;
  let shape;
  if (kind === "dot") shape = <circle className="hl-mark hl-dot" cx={0} cy={y} r={s + 1} />;
  else if (kind === "ring") shape = <circle className="hl-mark hl-ring" cx={0} cy={y} r={s - 0.5} />;
  else if (kind === "square") shape = <rect className="hl-mark hl-square" x={-s * 0.85} y={y - s * 0.85} width={s * 1.7} height={s * 1.7} />;
  else shape = <rect className="hl-mark hl-diamond" x={-s * 0.8} y={y - s * 0.8} width={s * 1.6} height={s * 1.6} transform={`rotate(45 0 ${y})`} />;
  return (
    <motion.g initial={false} animate={{ x }} transition={transition}>
      {shape}
    </motion.g>
  );
}

function Row({ output, checks, sx, width, inView, reduce }) {
  const entry = checks[output.key];
  if (!entry) return null;
  const multi = output.key === "toxicity";
  const transition = reduce ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 20, delay: 0.1 };
  const height = TOP + LANES.length * LANE_H + 6;
  const zero = sx(0);
  const first = entry.rho_removal;

  return (
    <div className="hl-row">
      <div className="hl-label">
        <strong>{output.label}</strong>
        <span>
          {first ? `${first.n_molecules.toLocaleString("en-US")} held-out molecules` : ""}
          {multi && first ? ` per assay` : ""}
        </span>
      </div>
      <svg className="hl-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <line className="hl-zero" x1={zero} x2={zero} y1={2} y2={height - 2} />
        {LANES.map((lane, i) => {
          const item = entry[lane.key];
          if (!item) return null;
          const y = TOP + i * LANE_H + LANE_H / 2 - 2;
          const lo = multi ? item.low : item.ci_low;
          const hi = multi ? item.high : item.ci_high;
          const value = inView ? item.mean : 0;
          return (
            <g key={lane.key} className={`hl-lane hl-lane-${lane.glyph}`}>
              <line className="hl-lane-line" x1={sx(DOMAIN[0])} x2={sx(DOMAIN[1])} y1={y} y2={y} />
              <motion.line className="hl-whisker" y1={y} y2={y} initial={false} animate={{ x1: sx(inView ? lo : 0), x2: sx(inView ? hi : 0) }} transition={transition} />
              <Glyph kind={lane.glyph} x={sx(value)} y={y} transition={transition} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function HighlightChecks() {
  const checks = explain.checks;
  const [ref, width] = useWidth(560);
  const view = useRef(null);
  const inView = useInView(view, { once: true, margin: "0px 0px -15% 0px" });
  const reduce = useReducedMotion();
  const stacked = width < 520;
  const plotWidth = Math.max(240, stacked ? width : width - 170);
  const sx = useMemo(() => scaleLinear().domain(DOMAIN).range([10, plotWidth - 10]), [plotWidth]);
  const ticks = [-0.2, 0, 0.2, 0.4, 0.6, 0.8, 1];

  return (
    <div className="hl" ref={view}>
      <ul className="hl-legend">
        {LANES.map((lane) => (
          <li key={lane.key}>
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className={`hl-glyph hl-glyph-${lane.glyph}`}>
              {lane.glyph === "dot" && <circle cx="8" cy="8" r="6" />}
              {lane.glyph === "ring" && <circle cx="8" cy="8" r="5.2" />}
              {lane.glyph === "square" && <rect x="3" y="3" width="10" height="10" />}
              {lane.glyph === "diamond" && <rect x="3.2" y="3.2" width="9.6" height="9.6" transform="rotate(45 8 8)" />}
            </svg>
            {lane.short}
          </li>
        ))}
      </ul>

      <p className="hl-note">Bars are 95% intervals over molecules. For toxicity, a dot is the mean over the 12 assays and the bar is their range.</p>

      <div className={`hl-plot ${stacked ? "is-stacked" : ""}`} ref={ref} role="img" aria-label="Agreement between rankings of the atoms of a molecule, for four outputs. The highlights agree with deleting atoms far more than shuffled or untrained highlights do. The numbers are in the table below.">
        {OUTPUTS.map((output) => (
          <Row key={output.key} output={output} checks={checks} sx={sx} width={plotWidth} inView={inView} reduce={reduce} />
        ))}
        <div className="hl-row hl-axis-row">
          <div className="hl-label" />
          <svg className="hl-svg" width={plotWidth} height={44} viewBox={`0 0 ${plotWidth} 44`} aria-hidden="true">
            <line className="strip-axis" x1={sx(DOMAIN[0])} x2={sx(DOMAIN[1])} y1={0.5} y2={0.5} />
            {ticks.map((t) => (
              <g key={t} transform={`translate(${sx(t)},0)`}>
                <line className="strip-tick" y1={0} y2={5} />
                <text className="strip-tick-label" y={20} textAnchor="middle">
                  {t === 0 ? "0" : t.toFixed(1).replace("-", "\u2212")}
                </text>
              </g>
            ))}
            <text className="strip-unit" x={plotWidth - 10} y={38} textAnchor="end">
              Spearman correlation inside a molecule, 1 = same order
            </text>
          </svg>
        </div>
      </div>
    </div>
  );
}
