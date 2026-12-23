import { useMemo, useRef, useState } from "react";
import { motion, useTransform } from "framer-motion";
import { scaleLinear } from "d3-scale";
import { max } from "d3-array";
import { useWidth } from "../lib/useMeasure";
import { PROPERTIES, formatSigned, percentileOf, referenceFor } from "../lib/properties";

// Vertical layout of the strip, in px.
const HEIGHT = 128;
const PAD_X = 12;
const Y_WIDE = 8; // dashed whisker: error on new scaffolds
const Y_NEAR = 21; // solid whisker and the prediction itself
const LABEL_Y = 37;
const HIST_TOP = 48;
const BASE = 100;

/**
 * One property drawn as a ruler. The blue silhouette is the measured data the model learned from.
 * The magenta pin is the model's answer, with its typical error as whiskers.
 * `spring` is a motion value in data units that the parent animates and shares with the number.
 */
export default function Strip({ propKey, value, spring }) {
  const prop = PROPERTIES[propKey];
  const ref = referenceFor(propKey);
  const [box, width] = useWidth(640);
  const svgRef = useRef(null);
  const [hover, setHover] = useState(null);

  const [lo, hi] = prop.axis;
  const sx = useMemo(() => scaleLinear().domain([lo, hi]).range([PAD_X, Math.max(PAD_X + 10, width - PAD_X)]).clamp(true), [lo, hi, width]);

  const bars = useMemo(() => {
    const { edges, counts } = ref.bins;
    const peak = max(counts) || 1;
    return counts.map((count, i) => {
      const x0 = sx(edges[i]);
      const x1 = sx(edges[i + 1]);
      const h = ((BASE - HIST_TOP) * count) / peak;
      return { x: x0 + 0.5, w: Math.max(0.5, x1 - x0 - 1), y: BASE - h, h, i };
    });
  }, [ref, sx]);

  const rNear = ref.rmse.random.mean;
  const rWide = ref.rmse.scaffold.mean;

  const px = useTransform(spring, (v) => sx(v));
  const nearA = useTransform(spring, (v) => sx(v - rNear));
  const nearB = useTransform(spring, (v) => sx(v + rNear));
  const wideA = useTransform(spring, (v) => sx(v - rWide));
  const wideB = useTransform(spring, (v) => sx(v + rWide));

  const onMove = (event) => {
    const rect = svgRef.current.getBoundingClientRect();
    const x = event.clientX - rect.left;
    setHover(x < PAD_X - 4 || x > width - PAD_X + 4 ? null : sx.invert(x));
  };

  const hoverPct = hover == null ? null : percentileOf(hover, ref.quantiles);
  const hoverX = hover == null ? 0 : sx(hover);
  const labelText = hover == null ? "" : `${formatSigned(hover, prop.digits)}: ${Math.round(hoverPct)}% of measured values are lower`;
  const anchorEnd = hover != null && hoverX > width * 0.62;

  const ticks = prop.ticks;
  const hasValue = value != null;
  const description = `Distribution of ${ref.n.toLocaleString("en-US")} measured ${ref.dataset} values from ${formatSigned(ref.min, prop.digits)} to ${formatSigned(ref.max, prop.digits)} ${prop.unit}.${
    hasValue ? ` The predicted value is ${formatSigned(value, prop.digits)}.` : ""
  }`;

  return (
    <div className="strip" ref={box}>
      <svg
        ref={svgRef}
        width={width}
        height={HEIGHT}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        role="img"
        aria-label={description}
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {/* measured data */}
        <g className="strip-bars">
          {bars.map((bar) => (
            <rect
              key={bar.i}
              className="strip-bar"
              x={bar.x}
              y={bar.y}
              width={bar.w}
              height={bar.h}
              rx={1}
              style={{ animationDelay: `${bar.i * 11}ms` }}
            />
          ))}
        </g>

        {/* axis */}
        <line className="strip-axis" x1={sx(lo)} x2={sx(hi)} y1={BASE + 0.5} y2={BASE + 0.5} />
        {ticks.map((t) => (
          <g key={t} transform={`translate(${sx(t)},${BASE})`}>
            <line className="strip-tick" y1={0} y2={5} />
            <text className="strip-tick-label" y={20} textAnchor="middle">
              {formatSigned(t, 0)}
            </text>
          </g>
        ))}
        {width > 460 && (
          <text className="strip-unit" x={width - PAD_X} y={BASE + 20} textAnchor="end">
            {prop.unit}
          </text>
        )}

        {/* prediction */}
        {hasValue && (
          <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
            <motion.line className="whisker whisker-wide" x1={wideA} x2={wideB} y1={Y_WIDE} y2={Y_WIDE} />
            <motion.line className="whisker whisker-wide" x1={wideA} x2={wideA} y1={Y_WIDE - 4} y2={Y_WIDE + 4} />
            <motion.line className="whisker whisker-wide" x1={wideB} x2={wideB} y1={Y_WIDE - 4} y2={Y_WIDE + 4} />
            <motion.line className="whisker whisker-near" x1={nearA} x2={nearB} y1={Y_NEAR} y2={Y_NEAR} />
            <motion.line className="whisker whisker-near" x1={nearA} x2={nearA} y1={Y_NEAR - 5} y2={Y_NEAR + 5} />
            <motion.line className="whisker whisker-near" x1={nearB} x2={nearB} y1={Y_NEAR - 5} y2={Y_NEAR + 5} />
            <motion.line className="needle" x1={px} x2={px} y1={Y_NEAR} y2={BASE} />
            <motion.circle className="pin" cx={px} cy={Y_NEAR} r={6} />
            <motion.circle className="pin-foot" cx={px} cy={BASE} r={3.5} />
          </motion.g>
        )}

        {/* cursor */}
        {hover != null && (
          <g className="strip-cursor" pointerEvents="none">
            <line x1={hoverX} x2={hoverX} y1={HIST_TOP - 6} y2={BASE} />
            <text x={hoverX + (anchorEnd ? -7 : 7)} y={LABEL_Y} textAnchor={anchorEnd ? "end" : "start"}>
              {labelText}
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
