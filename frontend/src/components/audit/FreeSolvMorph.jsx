import { useEffect, useMemo, useRef, useState } from "react";
import { useInView, useMotionValueEvent, useReducedMotion, useSpring } from "framer-motion";
import { scaleLinear } from "d3-scale";
import { useWidth } from "../../lib/useMeasure";
import { formatSigned } from "../../lib/properties";
import audit from "../../data/audit.json";

const { z, real, z_stats: zStats, real_stats: realStats, scale, shift } = audit.freesolv;
const DOMAIN = [-27, 5];
const BINS = 44;
const H = 190;
const BASE = 150;

// Bin once in z space. The map from z to kcal/mol is a straight line, so counts never change.
const zMin = z[0];
const zMax = z[z.length - 1];
const step = (zMax - zMin) / BINS;
const counts = new Array(BINS).fill(0);
for (const v of z) counts[Math.min(BINS - 1, Math.floor((v - zMin) / step))] += 1;
const peak = Math.max(...counts);
const zEdges = Array.from({ length: BINS + 1 }, (_, i) => zMin + i * step);
const realEdges = zEdges.map((e) => scale * e + shift);

const lerp = (a, b, t) => a + (b - a) * t;

export default function FreeSolvMorph() {
  const [ref, width] = useWidth(640);
  const host = useRef(null);
  const inView = useInView(host, { once: true, amount: 0.6 });
  const reduce = useReducedMotion();
  const t = useSpring(0, { stiffness: 90, damping: 18 });
  const [now, setNow] = useState(0);
  const [touched, setTouched] = useState(false);
  useMotionValueEvent(t, "change", (v) => setNow(Math.min(1, Math.max(0, v))));

  // One slow play when it scrolls into view, so the point is made without anyone touching it.
  useEffect(() => {
    if (!inView || touched) return undefined;
    if (reduce) {
      t.jump(1);
      return undefined;
    }
    const id = setTimeout(() => t.set(1), 500);
    return () => clearTimeout(id);
  }, [inView, touched, reduce, t]);

  const sx = useMemo(() => scaleLinear().domain(DOMAIN).range([12, Math.max(80, width - 12)]), [width]);
  const bars = useMemo(
    () =>
      counts.map((c, i) => {
        const x0 = sx(lerp(zEdges[i], realEdges[i], now));
        const x1 = sx(lerp(zEdges[i + 1], realEdges[i + 1], now));
        const h = ((BASE - 14) * c) / peak;
        return { x: x0 + 0.5, w: Math.max(0.8, x1 - x0 - 1), y: BASE - h, h, i };
      }),
    [sx, now]
  );

  const stat = (key) => lerp(zStats[key], realStats[key], now);
  const unit = now < 0.02 ? "no unit (z-score)" : now > 0.98 ? "kcal/mol" : "between the two";
  const set = (v) => {
    setTouched(true);
    t.set(v);
  };

  return (
    <div className="morph" ref={host}>
      <div className="morph-readout">
        <p className="morph-unit">
          <span className="num morph-range">
            {formatSigned(stat("min"), 1)} to {formatSigned(stat("max"), 1)}
          </span>
          <span className="morph-unit-label">{unit}</span>
        </p>
        <p className="morph-note num">
          mean {formatSigned(stat("mean"), 2)}, sd {stat("sd").toFixed(2)}, {z.length} molecules
        </p>
      </div>

      <div className="morph-plot" ref={ref}>
        <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} aria-label="Histogram of the 642 FreeSolv hydration energies, stretched from z-scores to kcal per mol" role="img">
          {bars.map((b) => (
            <rect key={b.i} className="strip-bar morph-bar" x={b.x} y={b.y} width={b.w} height={b.h} rx={1} />
          ))}
          <line className="strip-axis" x1={sx(DOMAIN[0])} x2={sx(DOMAIN[1])} y1={BASE + 0.5} y2={BASE + 0.5} />
          {[-25, -20, -15, -10, -5, 0, 5].map((v) => (
            <g key={v} transform={`translate(${sx(v)},${BASE})`}>
              <line className="strip-tick" y1={0} y2={5} />
              <text className="strip-tick-label" y={21} textAnchor="middle">
                {formatSigned(v, 0)}
              </text>
            </g>
          ))}
          <text className="strip-unit" x={width - 12} y={BASE + 40} textAnchor="end">
            kcal/mol axis, fixed
          </text>
        </svg>
      </div>

      <div className="morph-controls">
        <button type="button" className="link-button" onClick={() => set(0)}>
          As the pipeline saw it
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={now}
          onChange={(e) => set(Number(e.target.value))}
          aria-label="Undo the normalisation, from z-scores to kcal per mol"
          aria-valuetext={`${Math.round(now * 100)} percent of the way to kcal per mol`}
        />
        <button type="button" className="link-button" onClick={() => set(1)}>
          As measured
        </button>
      </div>
    </div>
  );
}
