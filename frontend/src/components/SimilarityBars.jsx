import { motion, useReducedMotion } from "framer-motion";

const LABELS = { "<0.4": "below 0.4", "0.4-0.6": "0.4 to 0.6", "0.6-0.8": "0.6 to 0.8", ">=0.8": "0.8 or more" };
const AXIS_MAX = 1;
const TICKS = [0, 0.25, 0.5, 0.75, 1];

export default function SimilarityBars({ bins, unit }) {
  const reduce = useReducedMotion();
  const overall = bins.find((b) => b.bin === "all");
  const parts = bins.filter((b) => b.bin !== "all");
  const peak = Math.max(...parts.map((b) => b.rmse));

  return (
    <figure className="simbars">
      <div className="simbars-plot">
        {TICKS.map((t) => (
          <div key={t} className="simbars-grid" style={{ bottom: `${(t / AXIS_MAX) * 100}%` }}>
            <span className="num">{t}</span>
          </div>
        ))}
        <div className="simbars-overall" style={{ bottom: `${(overall.rmse / AXIS_MAX) * 100}%` }}>
          <span>All {overall.n.toLocaleString("en-US")} molecules: {overall.rmse.toFixed(3)}</span>
        </div>
        <div className="simbars-columns">
          {parts.map((b, i) => (
            <div key={b.bin} className="simbar-slot">
              <motion.div
                className={`simbar ${b.rmse === peak ? "is-peak" : ""}`}
                style={{ height: `${(b.rmse / AXIS_MAX) * 100}%`, transformOrigin: "bottom" }}
                initial={reduce ? false : { scaleY: 0 }}
                whileInView={{ scaleY: 1 }}
                viewport={{ once: true, amount: 0.7 }}
                transition={{ type: "spring", stiffness: 120, damping: 20, delay: i * 0.08 }}
              >
                <span className="simbar-value num">{b.rmse.toFixed(3)}</span>
              </motion.div>
            </div>
          ))}
        </div>
      </div>
      <div className="simbars-labels">
        {parts.map((b) => (
          <div key={b.bin} className="simbar-label">
            <strong>{LABELS[b.bin]}</strong>
            <span className="num">{b.n.toLocaleString("en-US")} molecules</span>
          </div>
        ))}
      </div>
      <figcaption className="simbars-caption">
        RMSE in {unit} by the highest Tanimoto similarity to any training molecule (Morgan fingerprints, radius 2, 2,048 bits).
      </figcaption>
    </figure>
  );
}
