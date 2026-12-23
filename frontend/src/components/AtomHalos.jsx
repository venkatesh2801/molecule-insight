import { useEffect, useId, useRef } from "react";
import { motion, useReducedMotion } from "framer-motion";

// Median distance from an atom to its nearest neighbour: about one bond length, in drawing units. Halo sizes are
// measured in bond lengths so they look the same on a small molecule and on a large one.
function bondLength(centres) {
  const near = [];
  centres.forEach((a, i) => {
    if (!a) return;
    let best = Infinity;
    centres.forEach((b, j) => {
      if (i !== j && b) best = Math.min(best, Math.hypot(a.x - b.x, a.y - b.y));
    });
    if (Number.isFinite(best)) near.push(best);
  });
  near.sort((x, y) => x - y);
  return near.length ? near[Math.floor(near.length / 2)] : 70;
}

// Soft halos behind the atoms of the drawing, one per atom: magenta pushes the prediction up, green pulls it down.
// The halo area follows the size of the share, relative to `scale`, so equal effects look equal in every molecule.
export default function AtomHalos({ centres, viewBox, shares, scale, active, onActive, onPin, onPlace }) {
  const reduce = useReducedMotion();
  const uid = useId().replace(/:/g, "");
  const svg = useRef(null);
  // The first bloom waits for the bonds to finish drawing; later changes (another property) start at once.
  const first = useRef(true);
  useEffect(() => {
    first.current = false;
  }, []);
  const length = bondLength(centres);
  const [width, height] = viewBox;

  const place = (index) => {
    const node = svg.current;
    const c = centres[index];
    if (!node || !c || !onPlace) return;
    const matrix = node.getScreenCTM();
    if (!matrix) return;
    const at = new DOMPoint(c.x, c.y).matrixTransform(matrix);
    const box = node.parentElement.getBoundingClientRect();
    onPlace({ left: at.x - box.left, top: at.y - box.top });
  };

  // An ease-out, not a spring: a spring can swing a radius below zero, which is invalid SVG.
  const spring = reduce ? { duration: 0 } : { duration: 0.7, ease: [0.22, 0.7, 0.2, 1] };

  return (
    <svg ref={svg} className="plate-halos" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      <defs>
        {["up", "down"].map((side) => (
          <radialGradient key={side} id={`${uid}-${side}`}>
            <stop offset="0%" style={{ stopColor: `var(--${side === "up" ? "prediction" : "pull"})`, stopOpacity: 0.95 }} />
            <stop offset="45%" style={{ stopColor: `var(--${side === "up" ? "prediction" : "pull"})`, stopOpacity: 0.55 }} />
            <stop offset="100%" style={{ stopColor: `var(--${side === "up" ? "prediction" : "pull"})`, stopOpacity: 0 }} />
          </radialGradient>
        ))}
      </defs>

      <g className="halo-layer">
        {centres.map((c, i) => {
          if (!c) return null;
          const share = shares ? shares[i] : 0;
          const t = Math.min(1, Math.abs(share) / scale);
          const visible = t >= 0.04;
          const r = visible ? length * (0.3 + 0.5 * Math.sqrt(t)) : 0;
          const dim = active != null && active !== i ? 0.35 : 1;
          const opacity = visible ? (0.32 + 0.68 * t) * dim : 0;
          return ["up", "down"].map((side) => {
            const mine = (side === "up") === share >= 0;
            return (
              <motion.circle
                key={`${i}-${side}`}
                className={`halo halo-${side}`}
                cx={c.x}
                cy={c.y}
                fill={`url(#${uid}-${side})`}
                initial={{ r: 0, opacity: 0 }}
                animate={{ r: mine ? r : 0, opacity: mine ? opacity : 0 }}
                transition={{ ...spring, delay: reduce ? 0 : (first.current ? 0.5 : 0) + Math.min(i * 0.018, 0.4) }}
              />
            );
          });
        })}
      </g>

      {active != null && centres[active] && <circle className="halo-ring" cx={centres[active].x} cy={centres[active].y} r={Math.max(length * 0.2, 11)} />}

      <g className="hit-layer">
        {centres.map((c, i) =>
          c ? (
            <circle
              key={i}
              className="atom-hit"
              cx={c.x}
              cy={c.y}
              r={Math.max(length * 0.34, 16)}
              onPointerEnter={() => {
                place(i);
                onActive(i);
              }}
              onPointerLeave={() => onActive(null)}
              onClick={() => {
                place(i);
                onPin(i);
              }}
            />
          ) : null
        )}
      </g>
    </svg>
  );
}
