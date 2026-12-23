import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { bondPath, rehome, sameGraph } from "../lib/skeleton";
import { createBody } from "../lib/softbody";
import { signed } from "../lib/explain";

const CLICK_MS = 900; // a press that moves less than a few pixels and ends within this time is a click

function Formula({ parts }) {
  return parts.map(([symbol, count]) => (
    <span key={symbol}>
      {symbol}
      {count > 1 && <sub>{count}</sub>}
    </span>
  ));
}

function ShareLine({ share, words }) {
  const size = Math.abs(share);
  if (size < 0.5 * 10 ** -words.digits) return <span className="tip-line">No effect on the {words.name}</span>;
  const up = share > 0;
  return (
    <span className="tip-line">
      <span className={up ? "tip-up" : "tip-down"}>{up ? "Raises" : "Lowers"}</span> {words.name} by {signed(size, words.digits).replace("+", "")} {words.unit}
    </span>
  );
}

/**
 * The molecule, drawn as a skeletal formula that behaves like jelly: atoms follow the pointer and spring back, a
 * passing cursor makes it wobble. With an explanation switched on, each atom glows orange (raises the number) or
 * teal (lowers it). Clicking an atom opens a small menu to swap its element.
 *
 * Everything that moves is written straight to the SVG by one animation loop; React only builds the elements.
 */
export default function MoleculeStage({ analysis, engineReady, hasText, name, why, swap, edit }) {
  const reduce = useReducedMotion();
  const uid = useId().replace(/:/g, "");
  const canvas = useRef(null);
  const svg = useRef(null);
  const bondEls = useRef([]);
  const atomEls = useRef([]);
  const haloEls = useRef([]);
  const tip = useRef(null);
  const pop = useRef(null);
  const body = useRef(null);
  const frame = useRef(0);
  const last = useRef(0);
  const size = useRef({ w: 640, h: 480 });
  const drag = useRef(null);
  const pointer = useRef(null);
  const carried = useRef(null); // the drawing on show, so a swap can keep its pose
  const born = useRef(0);
  const [hovered, setHovered] = useState(null);
  const [holding, setHolding] = useState(null);
  const [focusAt, setFocusAt] = useState(0);
  const [touched, setTouched] = useState(false);
  const [copied, setCopied] = useState(false);
  const restoreFocus = useRef(null); // the atom to focus again once the menu has closed

  const valid = Boolean(analysis?.valid);
  const key = valid ? analysis.smiles : "";

  // The skeleton to draw. A swap changes labels, not connections, so it keeps the pose the drawing already had.
  const sk = useMemo(() => {
    if (!valid) return null;
    const before = carried.current;
    return before && sameGraph(before.skeleton, analysis.skeleton) ? rehome(analysis.skeleton, before.home) : analysis.skeleton;
  }, [valid, analysis]); // eslint-disable-line react-hooks/exhaustive-deps

  const shares = why ? why.shares : null;
  const active = swap?.atom ?? holding ?? why?.hover ?? hovered;

  // ---- painting --------------------------------------------------------------------------------------------------
  const paint = useCallback(() => {
    const b = body.current;
    if (!b || !sk) return;
    const { pos, halo } = b;
    for (const bond of sk.bonds) bondEls.current[bond.i]?.setAttribute("d", bondPath(sk, pos, bond.i));
    for (let i = 0; i < sk.n; i += 1) {
      const x = pos[2 * i].toFixed(2);
      const y = pos[2 * i + 1].toFixed(2);
      atomEls.current[i]?.setAttribute("transform", `translate(${x} ${y})`);
      const pair = haloEls.current[i];
      if (!pair) continue;
      for (let side = 0; side < 2; side += 1) {
        const el = pair[side];
        if (!el) continue;
        const r = halo.r[2 * i + side];
        el.setAttribute("cx", x);
        el.setAttribute("cy", y);
        el.setAttribute("r", r > 0.4 ? r.toFixed(2) : "0");
        el.setAttribute("opacity", halo.o[2 * i + side].toFixed(3));
      }
    }
    // Anything anchored to an atom follows it.
    const place = (node, index, below) => {
      if (!node || index == null) return;
      const { w, h } = size.current;
      // The drawing is fitted inside the canvas ("meet"), so it may be letterboxed.
      const fit = Math.min(w / sk.view.width, h / sk.view.height);
      const x = (w - sk.view.width * fit) / 2 + pos[2 * index] * fit;
      const y = (h - sk.view.height * fit) / 2 + pos[2 * index + 1] * fit;
      const width = node.offsetWidth;
      const height = node.offsetHeight;
      const left = Math.min(Math.max(x - width / 2, 8), Math.max(8, w - width - 8));
      let top = y - height - 20;
      if (top < 8 || below) top = Math.min(y + 20, h - height - 8);
      node.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
      node.style.setProperty("--pointer", `${Math.min(Math.max(x - left, 14), width - 14).toFixed(1)}px`);
      node.dataset.below = top > y ? "true" : "false";
    };
    place(tip.current, tip.current?.dataset.atom ? Number(tip.current.dataset.atom) : null);
    place(pop.current, pop.current?.dataset.atom ? Number(pop.current.dataset.atom) : null);
  }, [sk]);

  const tick = useCallback(
    (now) => {
      const b = body.current;
      if (!b) {
        frame.current = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - last.current) / 1000));
      last.current = now;
      const moving = b.step(dt);
      paint();
      frame.current = moving ? requestAnimationFrame(tick) : 0;
    },
    [paint]
  );

  const kick = useCallback(() => {
    if (frame.current || !body.current) return;
    last.current = performance.now();
    frame.current = requestAnimationFrame(tick);
  }, [tick]);

  // ---- a new molecule --------------------------------------------------------------------------------------------
  useLayoutEffect(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    body.current = null;
    setTouched(false);
    if (!sk) {
      carried.current = null;
      return undefined;
    }
    const b = createBody(sk);
    const before = carried.current;
    if (before && sameGraph(before.skeleton, sk) && !reduce) b.pos.set(before.pos);
    else if (!reduce) b.scatter();
    b.quiet = 0;
    body.current = b;
    carried.current = { skeleton: sk, home: sk.atoms.map((a) => a.home), pos: b.pos };
    born.current = performance.now();
    setFocusAt(0);
    paint();
    kick();
    return () => {
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, [sk, reduce]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- halos -----------------------------------------------------------------------------------------------------
  useEffect(() => {
    const b = body.current;
    if (!b || !sk) return;
    if (!shares || !why) {
      b.setHalos(null);
    } else {
      const wait = Math.max(0, 0.55 - (performance.now() - born.current) / 1000);
      b.setHalos(
        sk.atoms.map((atom, i) => {
          const share = shares[i] ?? 0;
          const t = Math.min(1, Math.abs(share) / why.scale);
          if (t < 0.04) return null;
          const dim = active != null && active !== i ? 0.3 : 1;
          return { side: share >= 0 ? 0 : 1, r: sk.bondLength * (0.3 + 0.5 * Math.sqrt(t)), o: (0.34 + 0.66 * t) * dim, delay: reduce ? 0 : wait + Math.min(i * 0.02, 0.4) };
        })
      );
    }
    if (reduce) {
      b.snapHalos();
      paint();
    } else {
      kick();
    }
  }, [sk, shares, why?.scale, active, reduce]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- size of the canvas, for things that sit on top of it ------------------------------------------------------
  useEffect(() => {
    const node = canvas.current;
    if (!node) return undefined;
    const watch = new ResizeObserver(([entry]) => {
      size.current = { w: entry.contentRect.width, h: entry.contentRect.height };
      paint();
    });
    watch.observe(node);
    size.current = { w: node.clientWidth, h: node.clientHeight };
    return () => watch.disconnect();
  }, [paint]);

  // After the menu closes, the keyboard stays where it was: on the atom that was being edited.
  useEffect(() => {
    if (restoreFocus.current == null) return;
    const i = restoreFocus.current;
    restoreFocus.current = null;
    atomEls.current[i]?.focus();
  });

  // The tooltip and the menu are placed by the paint loop; place them as soon as they appear.
  useLayoutEffect(() => {
    paint();
  }, [active, swap?.atom, paint]);

  // ---- clicking outside, or Escape, closes the menu --------------------------------------------------------------
  useEffect(() => {
    if (swap?.atom == null) return undefined;
    const away = (event) => {
      if (pop.current?.contains(event.target) || event.target.closest?.("[data-atom]")) return;
      swap.onClose();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [swap?.atom, swap?.onClose]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- pointer ---------------------------------------------------------------------------------------------------
  const toDrawing = (event, matrix) => {
    const m = matrix || svg.current.getScreenCTM().inverse();
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(m);
  };

  const open = (i, fromKeyboard = false) => {
    setTouched(true);
    swap?.onOpen(i, fromKeyboard);
  };

  const onAtomDown = (event, i) => {
    if (!body.current || (event.pointerType === "mouse" && event.button !== 0)) return;
    const matrix = svg.current.getScreenCTM().inverse();
    const p = toDrawing(event, matrix);
    drag.current = { i, id: event.pointerId, x: event.clientX, y: event.clientY, at: performance.now(), moved: false, matrix };
    svg.current.setPointerCapture?.(event.pointerId);
    setFocusAt(i);
    setHolding(i);
    // Dragging is the person's own movement, so it stays on with reduced motion. Only the bounce afterwards goes.
    body.current.grab(i, p.x, p.y);
    kick();
  };

  const onSurfaceMove = (event) => {
    const d = drag.current;
    const b = body.current;
    if (!b) return;
    if (d && d.id === event.pointerId) {
      if (Math.hypot(event.clientX - d.x, event.clientY - d.y) > 5) {
        if (!d.moved) setTouched(true);
        d.moved = true;
      }
      const p = toDrawing(event, d.matrix);
      b.pull(p.x, p.y);
      kick();
      return;
    }
    if (event.pointerType !== "mouse" || reduce) return;
    // A cursor passing over the molecule nudges it.
    const p = toDrawing(event);
    const before = pointer.current;
    pointer.current = { x: p.x, y: p.y, at: event.timeStamp };
    if (!before) return;
    const dt = Math.max(8, event.timeStamp - before.at);
    const vx = ((p.x - before.x) / dt) * 1000;
    const vy = ((p.y - before.y) / dt) * 1000;
    if (Math.hypot(vx, vy) > 80) {
      b.poke(p.x, p.y, vx, vy);
      kick();
    }
  };

  const onSurfaceUp = (event) => {
    const d = drag.current;
    if (!d || d.id !== event.pointerId) return;
    drag.current = null;
    setHolding(null);
    svg.current.releasePointerCapture?.(event.pointerId);
    const b = body.current;
    if (b) {
      b.release();
      if (reduce) {
        b.settle();
        paint();
      } else {
        kick();
      }
    }
    if (!d.moved && performance.now() - d.at < CLICK_MS) open(d.i);
  };

  const onAtomKey = (event, i) => {
    const n = sk.n;
    const go = (to) => {
      event.preventDefault();
      setFocusAt(to);
      atomEls.current[to]?.focus();
    };
    if (event.key === "ArrowRight" || event.key === "ArrowDown") go((i + 1) % n);
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") go((i - 1 + n) % n);
    else if (event.key === "Home") go(0);
    else if (event.key === "End") go(n - 1);
    else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open(i, true);
    } else if (event.key === "Escape" && swap?.atom != null) {
      swap.onClose();
    }
  };

  const closeMenu = (atom) => {
    if (atom != null) {
      restoreFocus.current = atom;
      setFocusAt(atom);
    }
    swap.onClose();
  };

  const pickOption = (atom, option) => {
    restoreFocus.current = atom;
    setFocusAt(atom);
    swap.onPick(option);
  };

  // Inside the menu: Escape closes it, the arrow keys move between the element buttons.
  const onMenuKey = (event, atom) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(atom);
      return;
    }
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    const chips = [...event.currentTarget.querySelectorAll(".menu-chip:not(:disabled)")];
    const at = chips.indexOf(document.activeElement);
    if (at < 0 || !chips.length) return;
    event.preventDefault();
    chips[(at + step + chips.length) % chips.length].focus();
  };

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
  else if (!valid) message = "RDKit cannot read this structure. Check brackets, ring numbers and valence.";

  const shareOf = (i) => (why && shares ? shares[i] : null);
  const atomLabel = (i) => {
    const symbol = sk.atoms[i].symbol;
    const share = shareOf(i);
    const effect = share == null ? "" : `. ${share > 0 ? "Raises" : "Lowers"} the ${why.words.name} by ${signed(Math.abs(share), why.words.digits).replace("+", "")} ${why.words.unit}`;
    return `${symbol} atom ${i + 1}${effect}. Enter opens the menu to change it.`;
  };

  const popAtom = swap?.atom != null && sk && swap.atom < sk.n ? swap.atom : null;
  const tipAtom = popAtom == null && active != null && why && sk ? active : null;

  return (
    <figure className="stage">
      <div className={`stage-canvas ${valid ? "is-live" : ""}`} ref={canvas}>
        {sk && (
          <svg
            ref={svg}
            className="stage-svg"
            viewBox={`0 0 ${sk.view.width} ${sk.view.height}`}
            role="group"
            aria-label={`Structure of ${name || "the molecule"}. Drag atoms to play with it. Each atom is a button that opens a menu to swap its element.`}
            onPointerMove={onSurfaceMove}
            onPointerUp={onSurfaceUp}
            onPointerCancel={onSurfaceUp}
          >
            <defs>
              {["up", "down"].map((side) => (
                <radialGradient key={side} id={`${uid}-${side}`}>
                  <stop offset="0%" style={{ stopColor: `var(--${side})`, stopOpacity: 0.9 }} />
                  <stop offset="45%" style={{ stopColor: `var(--${side})`, stopOpacity: 0.5 }} />
                  <stop offset="100%" style={{ stopColor: `var(--${side})`, stopOpacity: 0 }} />
                </radialGradient>
              ))}
            </defs>

            <g className="layer-halos" aria-hidden="true">
              {sk.atoms.map((atom) => (
                <g key={atom.i}>
                  {["up", "down"].map((side, s) => (
                    <circle
                      key={side}
                      ref={(node) => {
                        (haloEls.current[atom.i] ||= [])[s] = node;
                      }}
                      r="0"
                      opacity="0"
                      fill={`url(#${uid}-${side})`}
                    />
                  ))}
                </g>
              ))}
            </g>

            <g className="layer-bonds" aria-hidden="true">
              {sk.bonds.map((bond) => (
                <path
                  key={bond.i}
                  ref={(node) => {
                    bondEls.current[bond.i] = node;
                  }}
                />
              ))}
            </g>

            <g className="layer-atoms">
              {sk.atoms.map((atom) => {
                const label = atom.label;
                const hit = Math.max(sk.bondLength * 0.36, 15);
                const is = active === atom.i;
                return (
                  <g
                    key={atom.i}
                    ref={(node) => {
                      atomEls.current[atom.i] = node;
                    }}
                    className={`atom ${is ? "is-active" : ""} ${swap?.atom === atom.i ? "is-open" : ""}`}
                    data-atom={atom.i}
                    role="button"
                    tabIndex={focusAt === atom.i ? 0 : -1}
                    aria-label={atomLabel(atom.i)}
                    aria-expanded={swap?.atom === atom.i}
                    onPointerDown={(event) => onAtomDown(event, atom.i)}
                    onPointerEnter={(event) => {
                      if (event.pointerType === "touch") return;
                      setHovered(atom.i);
                      why?.onHover(atom.i);
                    }}
                    onPointerLeave={() => {
                      setHovered(null);
                      why?.onHover(null);
                    }}
                    onFocus={() => {
                      setHovered(atom.i);
                      why?.onHover(atom.i);
                    }}
                    onBlur={() => {
                      setHovered(null);
                      why?.onHover(null);
                    }}
                    onKeyDown={(event) => onAtomKey(event, atom.i)}
                  >
                    <circle className="atom-ring" r={Math.max(sk.bondLength * 0.27, 12)} />
                    {!label && <circle className="atom-dot" r="3.2" />}
                    {label && (
                      <text key={label.runs.map((r) => r.text).join("")} className="atom-label" y={label.baseline} aria-hidden="true">
                        {label.runs.map((run, k) => (
                          <tspan key={k} x={run.x.toFixed(2)} y={(label.baseline + run.y).toFixed(2)} fontSize={run.size.toFixed(2)}>
                            {run.text}
                          </tspan>
                        ))}
                      </text>
                    )}
                    <circle className="atom-hit" r={hit} />
                  </g>
                );
              })}
            </g>
          </svg>
        )}

        {message && (
          <p className={`stage-message ${engineReady && hasText ? "is-warning" : ""}`} role="status">
            {message}
          </p>
        )}

        {valid && edit?.edited && (
          <div className="stage-tools">
            <button type="button" onClick={edit.onUndo}>
              Undo
            </button>
            <button type="button" onClick={edit.onReset}>
              Reset
            </button>
          </div>
        )}

        {valid && !touched && !edit?.edited && (
          <p className="stage-hint" aria-hidden="true">
            Drag an atom. Click one to swap it.
          </p>
        )}

        {tipAtom != null && (
          <div className="stage-tip" ref={tip} data-atom={tipAtom} role="status">
            <span className="tip-atom">
              {sk.atoms[tipAtom].symbol}
              <sub>{tipAtom + 1}</sub>
            </span>
            <ShareLine share={shares[tipAtom]} words={why.words} />
          </div>
        )}

        {popAtom != null && (
          <div className="stage-menu" ref={pop} data-atom={popAtom} role="dialog" aria-label={`Swap atom ${popAtom + 1}`} onKeyDown={(event) => onMenuKey(event, popAtom)}>
            <div className="menu-head">
              <span className="tip-atom">
                {sk.atoms[popAtom].symbol}
                <sub>{popAtom + 1}</sub>
              </span>
              {why && shares ? <ShareLine share={shares[popAtom]} words={why.words} /> : <span className="tip-line">Swap this atom</span>}
              <button type="button" className="menu-close" onClick={() => closeMenu(popAtom)} aria-label="Close menu">
                &times;
              </button>
            </div>
            {swap.options ? (
              <>
                <div className="menu-chips" role="group" aria-label="Replace with">
                  {swap.options.map((option) => {
                    const delta = swap.deltas?.[option.element];
                    return (
                      <button
                        key={option.element}
                        type="button"
                        className={`menu-chip ${option.current ? "is-current" : ""}`}
                        disabled={!option.valid || option.current}
                        aria-pressed={option.current}
                        title={option.current ? "This is the current atom" : option.valid ? undefined : "That would not be a valid molecule"}
                        onClick={() => pickOption(popAtom, option)}
                        autoFocus={swap.focus && option.valid && !option.current && swap.options.find((o) => o.valid && !o.current) === option}
                      >
                        <span className="chip-element">{option.element[0].toUpperCase() + option.element.slice(1)}</span>
                        {!option.current && option.valid && (
                          <span className={`chip-delta ${delta == null ? "is-wait" : delta >= 0 ? "is-up" : "is-down"}`}>{delta == null ? "\u00b7" : signed(delta, swap.digits)}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <p className="menu-note">{swap.note}</p>
              </>
            ) : (
              <p className="menu-note">{swap.message}</p>
            )}
          </div>
        )}
      </div>

      <figcaption className="stage-caption">
        {valid ? (
          <>
            <span className="stage-name">{name || "Your molecule"}</span>
            <span className="stage-facts">
              <span className="stage-formula" aria-label="Molecular formula">
                <Formula parts={analysis.formula} />
              </span>
              <span>{analysis.weight.toFixed(1)} g/mol</span>
              <button type="button" className="stage-copy" onClick={copy} title={analysis.canonical}>
                {copied ? "Copied" : "Copy SMILES"}
              </button>
            </span>
          </>
        ) : (
          <span className="stage-name is-muted">No structure</span>
        )}
      </figcaption>
    </figure>
  );
}
