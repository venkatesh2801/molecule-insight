import { useMemo, useState } from "react";
import { AnimatePresence, motion, useTransform } from "framer-motion";
import { scaleLinear } from "d3-scale";
import { useWidth } from "../lib/useMeasure";
import useSprung from "../lib/useSprung";

const ROW_H = 68;
const MID = ROW_H / 2;
const PAD_X = 16;
const JITTER = [-12, 5, -3, 12, -8, 9, 0];

function Seed({ value, sx, origin, delay, y, color }) {
  const v = useSprung(value, { from: origin, delay });
  const cx = useTransform(v, (d) => sx(d));
  return <motion.circle cx={cx} cy={y} r={3.3} fill={color} fillOpacity={0.55} />;
}

function RowPlot({ row, sx, width, domain, ticks, reference, showSeeds, index }) {
  const origin = domain[0];
  const delay = index * 70;
  const aMean = useSprung(row.a.mean, { from: origin, delay });
  const bMean = useSprung(row.b.mean, { from: origin, delay: delay + 90 });
  const aSd = useSprung(row.a.sd, { from: 0, delay });
  const bSd = useSprung(row.b.sd, { from: 0, delay: delay + 90 });

  const ax = useTransform(aMean, (d) => sx(d));
  const bx = useTransform(bMean, (d) => sx(d));
  const aLo = useTransform([aMean, aSd], ([m, s]) => sx(m - s));
  const aHi = useTransform([aMean, aSd], ([m, s]) => sx(m + s));
  const bLo = useTransform([bMean, bSd], ([m, s]) => sx(m - s));
  const bHi = useTransform([bMean, bSd], ([m, s]) => sx(m + s));
  const color = row.color;

  return (
    <svg className="db-svg" width={width} height={ROW_H} viewBox={`0 0 ${width} ${ROW_H}`} aria-hidden="true">
      {ticks.map((t) => (
        <line key={t} className="db-grid" x1={sx(t)} x2={sx(t)} y1={8} y2={ROW_H - 8} />
      ))}
      {reference && <line className="db-reference" x1={sx(reference.value)} x2={sx(reference.value)} y1={4} y2={ROW_H - 4} />}
      <line className="db-baseline" x1={sx(domain[0])} x2={sx(domain[1])} y1={MID} y2={MID} />

      <motion.line x1={ax} x2={bx} y1={MID} y2={MID} stroke={color} strokeOpacity={0.24} strokeWidth={12} strokeLinecap="round" />

      <g className={`db-seeds ${showSeeds ? "" : "is-hidden"}`}>
        {row.a.values.map((v, i) => (
          <Seed key={`a${i}`} value={v} sx={sx} origin={origin} delay={delay + i * 25} y={MID + JITTER[i % JITTER.length]} color={color} />
        ))}
        {row.b.values.map((v, i) => (
          <Seed key={`b${i}`} value={v} sx={sx} origin={origin} delay={delay + 90 + i * 25} y={MID + JITTER[(i + 3) % JITTER.length]} color={color} />
        ))}
      </g>

      {/* seed-to-seed spread: one sample standard deviation either side of the mean */}
      <motion.line x1={aLo} x2={aHi} y1={MID} y2={MID} stroke={color} strokeWidth={2} />
      <motion.line x1={bLo} x2={bHi} y1={MID} y2={MID} stroke={color} strokeWidth={2} />

      <motion.circle cx={ax} cy={MID} r={8} fill={color} stroke="var(--bench)" strokeWidth={2.5} />
      <motion.circle cx={bx} cy={MID} r={7.5} fill="var(--bench)" stroke={color} strokeWidth={3.2} />
    </svg>
  );
}

function Axis({ sx, width, domain, ticks, unit, reference }) {
  return (
    <svg className="db-axis-svg" width={width} height={44} viewBox={`0 0 ${width} 44`} aria-hidden="true">
      <line className="strip-axis" x1={sx(domain[0])} x2={sx(domain[1])} y1={0.5} y2={0.5} />
      <AnimatePresence initial={false}>
        {ticks.map((t) => (
          <motion.g key={t} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} transform={`translate(${sx(t)},0)`}>
            <line className="strip-tick" y1={0} y2={5} />
            <text className="strip-tick-label" y={20} textAnchor="middle">
              {Number.isInteger(t) ? t : String(t)}
            </text>
          </motion.g>
        ))}
      </AnimatePresence>
      {reference && (
        <text className="db-reference-label" x={sx(reference.value) + 4} y={37} textAnchor="start">
          {reference.label}
        </text>
      )}
      <text className="strip-unit" x={width - PAD_X} y={37} textAnchor="end">
        {unit}
      </text>
    </svg>
  );
}

export default function Dumbbell({ rows, seriesA, seriesB, domain, unit, digits, reference, showSeeds }) {
  const [plotRef, width] = useWidth(520);
  const [hover, setHover] = useState(null);
  const sx = useMemo(() => scaleLinear().domain(domain).range([PAD_X, Math.max(PAD_X + 40, width - PAD_X)]), [domain, width]);
  const ticks = useMemo(() => sx.ticks(domain[1] - domain[0] > 1.2 ? 6 : 4), [sx, domain]);
  const fmt = (v) => v.toFixed(digits);

  return (
    <div className="dumbbell" onPointerLeave={() => setHover(null)}>
      <ul className="db-legend">
        <li>
          <i className="glyph glyph-filled" aria-hidden="true" />
          {seriesA.label}
        </li>
        <li>
          <i className="glyph glyph-ring" aria-hidden="true" />
          {seriesB.label}
        </li>
        <li>
          <i className="glyph glyph-seed" aria-hidden="true" />
          One dot per seed
        </li>
        <li>Bars are one standard deviation across seeds</li>
      </ul>

      <AnimatePresence initial={false}>
        {rows.map((row, index) => (
          <motion.div
            key={row.id}
            className={`db-row ${hover && hover !== row.id ? "is-dim" : ""}`}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 0.7, 0.2, 1] }}
            onPointerEnter={() => setHover(row.id)}
          >
            <div className="db-head">
              <div className="db-label">
                <strong>
                  <i className="db-chip" style={{ background: row.color }} aria-hidden="true" />
                  {row.label}
                </strong>
                <span>{row.note}</span>
              </div>
              <div className="db-values">
                <span>
                  <i className="glyph glyph-filled" style={{ "--c": row.color }} aria-hidden="true" />
                  <b className="num">{fmt(row.a.mean)}</b> <span className="pm">&plusmn; {fmt(row.a.sd)}</span>
                </span>
                <span>
                  <i className="glyph glyph-ring" style={{ "--c": row.color }} aria-hidden="true" />
                  <b className="num">{fmt(row.b.mean)}</b> <span className="pm">&plusmn; {fmt(row.b.sd)}</span>
                </span>
                <span className="sr-only">
                  {seriesA.label} then {seriesB.label}, {row.a.n} seeds
                </span>
              </div>
            </div>
            <div className="db-plot">
              <RowPlot row={row} sx={sx} width={width} domain={domain} ticks={ticks} reference={reference} showSeeds={showSeeds} index={index} />
            </div>
          </motion.div>
        ))}
      </AnimatePresence>

      <div className="db-row db-row-axis">
        <div className="db-plot" ref={plotRef}>
          <Axis sx={sx} width={width} domain={domain} ticks={ticks} unit={unit} reference={reference} />
        </div>
      </div>
    </div>
  );
}
