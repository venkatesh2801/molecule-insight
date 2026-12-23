import { motion, useReducedMotion } from "framer-motion";
import { useWidth } from "../lib/useMeasure";
import { scaleLinear } from "d3-scale";

const NAMES = { esol: "ESOL", freesolv: "FreeSolv", lipophilicity: "Lipophilicity" };

function settingLabel(row) {
  if (row.setting.startsWith("AqSolDB")) return `${NAMES[row.dataset]}, trained on AqSolDB`;
  return `${NAMES[row.dataset]}, ${row.setting.startsWith("scaffold") ? "scaffold" : "random"} split`;
}

export default function CoverageChart({ rows, nominal = 0.95 }) {
  const [ref, width] = useWidth(480);
  const reduce = useReducedMotion();
  const sx = scaleLinear().domain([0, 1]).range([8, Math.max(60, width - 8)]);

  return (
    <div className="coverage" role="table" aria-label="Share of true values inside the 95% interval">
      <div className="cov-head" role="row">
        <span role="columnheader" />
        <span role="columnheader" className="cov-axis-label">
          Share of true values inside &plusmn;1.96 standard deviations
        </span>
        <span role="columnheader" className="cov-pct">
          Inside
        </span>
        <span role="columnheader" className="cov-rho">
          Spread vs error
        </span>
      </div>
      {rows.map((row, i) => (
        <div className="cov-row" role="row" key={`${row.dataset}-${row.setting}`}>
          <span className="cov-label" role="cell">
            <strong>{settingLabel(row)}</strong>
            <span className="num">{row.n_test.toLocaleString("en-US")} test molecules</span>
          </span>
          <span className="cov-plot" role="cell" ref={i === 0 ? ref : undefined}>
            <svg width={width} height={44} viewBox={`0 0 ${width} 44`} aria-hidden="true">
              {[0, 0.25, 0.5, 0.75, 1].map((t) => (
                <line key={t} className="db-grid" x1={sx(t)} x2={sx(t)} y1={6} y2={38} />
              ))}
              <line className="strip-axis" x1={sx(0)} x2={sx(1)} y1={22} y2={22} />
              <line className="cov-nominal" x1={sx(nominal)} x2={sx(nominal)} y1={4} y2={40} />
              <motion.line
                className="cov-gap"
                y1={22}
                y2={22}
                x1={sx(0)}
                initial={reduce ? false : { x2: sx(0) }}
                animate={reduce ? { x2: sx(row.coverage_196sd) } : undefined}
                whileInView={{ x2: sx(row.coverage_196sd) }}
                viewport={{ once: true, amount: 0.8 }}
                transition={{ type: "spring", stiffness: 110, damping: 20, delay: i * 0.06 }}
              />
              <motion.circle
                className="cov-dot"
                cy={22}
                r={7}
                initial={reduce ? false : { cx: sx(0) }}
                animate={reduce ? { cx: sx(row.coverage_196sd) } : undefined}
                whileInView={{ cx: sx(row.coverage_196sd) }}
                viewport={{ once: true, amount: 0.8 }}
                transition={{ type: "spring", stiffness: 110, damping: 20, delay: i * 0.06 }}
              />
            </svg>
          </span>
          <b className="cov-pct num" role="cell">
            {Math.round(row.coverage_196sd * 100)}%
          </b>
          <span className="cov-rho num" role="cell">
            {row.rho_sd.toFixed(2)}
            <span className="pm"> [{row.rho_sd_lo.toFixed(2)}, {row.rho_sd_hi.toFixed(2)}]</span>
          </span>
        </div>
      ))}
      <div className="cov-foot" role="row">
        <span />
        <span className="cov-nominal-note">
          <i className="tick-key tick-key-threshold" aria-hidden="true" /> 95% is what a trustworthy interval would give
        </span>
        <span />
        <span />
      </div>
    </div>
  );
}
