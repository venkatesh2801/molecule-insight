import { useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import AtomHalos from "./AtomHalos";
import { formatSigned } from "../lib/properties";

function drawIn(svg) {
  const bonds = [...svg.querySelectorAll("path[class^='bond-']")];
  const labels = [...svg.querySelectorAll("path[class^='atom-']")];
  const ease = "cubic-bezier(0.22, 0.7, 0.2, 1)";
  bonds.forEach((el, i) => {
    const delay = Math.min(i * 34, 700);
    const stroked = (el.getAttribute("style") || "").includes("fill:none");
    if (stroked && typeof el.getTotalLength === "function") {
      const length = el.getTotalLength();
      el.style.strokeDasharray = `${length}`;
      el.animate([{ strokeDashoffset: length }, { strokeDashoffset: 0 }], { duration: 420, delay, easing: ease, fill: "backwards" });
    } else {
      el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay, easing: ease, fill: "backwards" });
    }
  });
  labels.forEach((el, i) => {
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: 180 + Math.min(i * 34, 700), easing: ease, fill: "backwards" });
  });
}

function ShareLine({ share, words }) {
  const size = Math.abs(share);
  if (size < 0.5 * 10 ** -words.digits) return <span className="halo-tip-line">Does not move the {words.name}</span>;
  const up = share > 0;
  return (
    <span className="halo-tip-line">
      <span className={up ? "tip-up" : "tip-down"}>{up ? "Pushes" : "Pulls"} the {words.name} {up ? "up" : "down"}</span> by {formatSigned(size, words.digits)} {words.unit}
    </span>
  );
}

function Subscripted({ parts }) {
  return parts.map(([symbol, count]) => (
    <span key={symbol}>
      {symbol}
      {count > 1 && <sub>{count}</sub>}
    </span>
  ));
}

// `why` is null for a plain drawing. Otherwise: { shares, scale, words, symbols, hover, onHover } and the atoms are
// shaded by how much each one moves the prediction.
export default function MoleculePlate({ analysis, engineReady, name, hasText, loading, why }) {
  const host = useRef(null);
  const reduce = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const [pinned, setPinned] = useState(null);
  const [place, setPlace] = useState(null);
  const key = analysis?.valid ? analysis.canonical : "";
  const hover = why ? why.hover : null;
  const active = hover ?? pinned;

  // A pinned atom belongs to one molecule and one explanation view.
  useLayoutEffect(() => setPinned(null), [key, why?.shares]);

  useLayoutEffect(() => {
    const node = host.current;
    if (!node) return;
    node.innerHTML = key ? analysis.svg : "";
    const svg = node.querySelector("svg");
    if (svg && !reduce) drawIn(svg);
  }, [key, reduce]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(analysis.canonical);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard unavailable */
    }
  };

  let message = "";
  if (!engineReady) message = "Loading the chemistry engine";
  else if (!hasText) message = "Type a SMILES string to draw it";
  else if (!analysis?.valid) message = "RDKit cannot read this structure. Check brackets, ring numbers and valence.";

  return (
    <figure className="plate">
      <span className="crop crop-tl" aria-hidden="true" />
      <span className="crop crop-tr" aria-hidden="true" />
      <span className="crop crop-bl" aria-hidden="true" />
      <span className="crop crop-br" aria-hidden="true" />

      <div className={`plate-stage ${why ? "is-explained" : ""}`}>
        <div className="plate-canvas">
          <div className="plate-art" ref={host} role="img" aria-label={key ? `Structure of ${name || key}${why ? ". Atoms are shaded by how much each moves the prediction; the list below gives the numbers." : ""}` : "Structure drawing"} />
          {why && analysis?.valid && (
            <div className="plate-overlay">
              <AtomHalos
                key={key}
                centres={analysis.centres}
                viewBox={analysis.viewBox}
                shares={why.shares}
                scale={why.scale}
                active={active}
                onActive={why.onHover}
                onPin={(i) => setPinned((current) => (current === i ? null : i))}
                onPlace={setPlace}
              />
              {active != null && place && (
                <div className={`halo-tip ${place.top < 78 ? "is-below" : ""}`} style={{ left: `clamp(113px, ${place.left}px, calc(100% - 113px))`, top: `${place.top}px` }} role="status">
                  <span className="halo-tip-atom">
                    {analysis.symbols[active]}
                    <sub>{active + 1}</sub>
                  </span>
                  <ShareLine share={why.shares[active]} words={why.words} />
                </div>
              )}
            </div>
          )}
        </div>
        {message && (
          <p className={`plate-message ${engineReady && hasText ? "is-warning" : ""}`} role="status">
            {message}
          </p>
        )}
        {loading && <span className="plate-scan" aria-hidden="true" />}
      </div>

      <figcaption className="plate-caption">
        {analysis?.valid ? (
          <>
            <span className="plate-name">{name || "Your molecule"}</span>
            <span className="plate-facts">
              <span className="plate-formula" aria-label="Molecular formula">
                <Subscripted parts={analysis.formula} />
              </span>
              <span className="plate-weight">{analysis.weight.toFixed(2)} g/mol</span>
            </span>
            <button type="button" className="plate-smiles" onClick={copy} title="Copy canonical SMILES">
              <code>{analysis.canonical}</code>
              <span className="plate-copy">{copied ? "Copied" : "Copy"}</span>
            </button>
          </>
        ) : (
          <span className="plate-name plate-name-muted">No structure</span>
        )}
      </figcaption>
    </figure>
  );
}
