import { useEffect } from "react";
import { motion, useReducedMotion, useSpring, useTransform } from "framer-motion";
import Strip from "./Strip";
import { PROPERTIES, comparisonText, formatSigned, formatValue, referenceFor } from "../lib/properties";

const SPRING = { stiffness: 100, damping: 15, mass: 1 };

export default function Readout({ propKey, value, loading, onExplain }) {
  const prop = PROPERTIES[propKey];
  const ref = referenceFor(propKey);
  const reduce = useReducedMotion();
  const spring = useSpring(ref.mean, SPRING);
  const text = useTransform(spring, (v) => formatValue(propKey, v));
  const has = value != null;

  useEffect(() => {
    if (!has) {
      spring.jump(ref.mean);
    } else if (reduce) {
      spring.jump(value);
    } else {
      spring.set(value);
    }
  }, [has, value, reduce, spring, ref.mean]);

  const near = ref.rmse.random;
  const wide = ref.rmse.scaffold;

  return (
    <section className="readout" aria-labelledby={`readout-${propKey}`}>
      <div className="readout-head">
        <h3 id={`readout-${propKey}`}>{prop.title}</h3>
        <p className="readout-plain">{prop.plain}</p>
        <p className={`readout-value ${has ? "" : "is-empty"}`}>
          <motion.span className="num readout-number">{text}</motion.span>
          <span className="readout-unit">{prop.unit}</span>
        </p>
        {!has && <p className="readout-ghost">Mean of the measured data</p>}
        {has && onExplain && (
          <button type="button" className="link-button readout-why" onClick={onExplain}>
            Show which atoms decide this
          </button>
        )}
      </div>

      <div className="readout-body">
        <Strip propKey={propKey} value={has ? value : null} spring={spring} />

        <ul className="strip-legend">
          <li>
            <span className="swatch swatch-measured" aria-hidden="true" />
            Measured, {ref.dataset}: {ref.n.toLocaleString("en-US")} compounds
          </li>
          {has && (
            <>
              <li>
                <span className="swatch swatch-near" aria-hidden="true" />
                Typical error, random split: ±{formatSigned(near.mean, prop.digits).replace("\u2212", "")}
              </li>
              <li>
                <span className="swatch swatch-wide" aria-hidden="true" />
                New scaffolds: ±{formatSigned(wide.mean, prop.digits).replace("\u2212", "")}
              </li>
            </>
          )}
        </ul>

        <p className="readout-sentence">{has ? comparisonText(propKey, value) : loading ? "Running the model." : "Press Predict to place a molecule on this scale of measured values."}</p>
        <p className="readout-method">
          Held-out RMSE on {ref.dataset}: {near.mean.toFixed(prop.digits)} on random splits ({near.seeds} seeds, {near.n_test} test molecules) and {wide.mean.toFixed(prop.digits)} on scaffold splits ({wide.seeds}{" "}
          seeds, {wide.n_test} test molecules), in {prop.unit}.
        </p>
      </div>
    </section>
  );
}
