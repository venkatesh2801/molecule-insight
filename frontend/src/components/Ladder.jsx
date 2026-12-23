import { useMemo } from "react";
import { motion } from "framer-motion";
import { signed } from "../lib/explain";

const ROWS = 6;

// The atoms that move the answer most, as bars that grow left (lowers) or right (raises) from a centre line.
export default function Ladder({ atoms, shares, scale, words, hover, onHover }) {
  const { rows, rest } = useMemo(() => {
    const order = shares.map((share, index) => ({ index, share })).sort((a, b) => Math.abs(b.share) - Math.abs(a.share));
    const others = order.slice(ROWS);
    return { rows: order.slice(0, ROWS), rest: others.length ? { count: others.length, sum: others.reduce((total, o) => total + o.share, 0) } : null };
  }, [shares]);

  const bar = (share) => (
    <span className="ladder-track" aria-hidden="true">
      <span className="ladder-axis" />
      <motion.span
        className={`ladder-fill ${share >= 0 ? "is-up" : "is-down"}`}
        initial={false}
        animate={{ width: `${Math.min(1, Math.abs(share) / scale) * 50}%` }}
        transition={{ type: "spring", stiffness: 170, damping: 24 }}
      />
    </span>
  );

  return (
    <ul className="ladder">
      {rows.map(({ index, share }) => (
        <li key={index}>
          <button
            type="button"
            className={`ladder-row ${hover === index ? "is-hover" : ""}`}
            onPointerEnter={() => onHover(index)}
            onPointerLeave={() => onHover(null)}
            onFocus={() => onHover(index)}
            onBlur={() => onHover(null)}
          >
            <span className="ladder-atom">
              {atoms[index]}
              <sub>{index + 1}</sub>
            </span>
            {bar(share)}
            <span className="ladder-value num">{signed(share, words.digits)}</span>
          </button>
        </li>
      ))}
      {rest && (
        <li className="ladder-rest">
          <span className="ladder-row">
            <span className="ladder-atom">{rest.count} more</span>
            {bar(rest.sum)}
            <span className="ladder-value num">{signed(rest.sum, words.digits)}</span>
          </span>
        </li>
      )}
    </ul>
  );
}
