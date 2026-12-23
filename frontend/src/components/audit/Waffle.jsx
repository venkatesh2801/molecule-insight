import { useEffect, useRef } from "react";
import { animate, useInView, useReducedMotion } from "framer-motion";
import { useWidth } from "../../lib/useMeasure";

// One square per AqSolDB row. The dark ones are rows that are the same molecule as something in ESOL.
// When `removed` is true the dark squares dissolve, in the order they were drawn, which is what the
// de-duplication step does to the training set.
export default function Waffle({ total, highlighted, removed }) {
  const [ref, width] = useWidth(640);
  const canvas = useRef(null);
  const inView = useInView(canvas, { once: true, amount: 0.4 });
  const reduce = useReducedMotion();
  const state = useRef({ n: 0, fade: 0 });
  const paintRef = useRef(null);

  const size = width >= 600 ? 4 : 3;
  const cols = Math.max(20, Math.floor(width / size));
  const rows = Math.ceil(total / cols);
  const w = cols * size;
  const h = rows * size;

  // Drawing code, rebuilt only when the grid changes shape.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return undefined;
    const dpr = window.devicePixelRatio || 1;
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
    const ctx = el.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(document.documentElement);
    const light = css.getPropertyValue("--measured-wash").trim() || "#dfe8fb";
    const dark = css.getPropertyValue("--measured").trim() || "#2457d6";
    const ghost = css.getPropertyValue("--slate-soft").trim() || "#8a97ab";
    const gap = 1;

    const paint = () => {
      const { n, fade } = state.current;
      const lit = Math.round(n);
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < total; i += 1) {
        const x = (i % cols) * size + gap / 2;
        const y = Math.floor(i / cols) * size + gap / 2;
        if (i < highlighted && i < lit) {
          // Each square leaves a little after the one before it, so the band empties as a wave.
          const local = Math.min(1, Math.max(0, fade * 1.7 - (i / highlighted) * 0.7));
          if (local > 0) {
            // A removed row leaves a single dot where its square was, so the gap stays visible.
            ctx.globalAlpha = local;
            ctx.fillStyle = ghost;
            ctx.fillRect(x + (size - gap) / 2 - 0.5, y + (size - gap) / 2 - 0.5, 1, 1);
          }
          if (local >= 1) continue;
          ctx.globalAlpha = 1 - local;
          ctx.fillStyle = dark;
        } else {
          ctx.globalAlpha = 1;
          ctx.fillStyle = light;
        }
        ctx.fillRect(x, y, size - gap, size - gap);
      }
      ctx.globalAlpha = 1;
    };

    paintRef.current = paint;
    paint();
    return () => {
      paintRef.current = null;
    };
  }, [w, h, size, cols, total, highlighted]);

  // The dark squares count up once, when the chart scrolls into view.
  useEffect(() => {
    if (!inView) return undefined;
    const controls = animate(0, highlighted, {
      duration: reduce ? 0 : 1.4,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => {
        state.current.n = v;
        paintRef.current?.();
      }
    });
    return () => controls.stop();
  }, [inView, highlighted, reduce]);

  // Removing the overlap dissolves them.
  useEffect(() => {
    const controls = animate(state.current.fade, removed ? 1 : 0, {
      duration: reduce ? 0 : 0.9,
      ease: [0.45, 0, 0.2, 1],
      onUpdate: (v) => {
        state.current.fade = v;
        paintRef.current?.();
      }
    });
    return () => controls.stop();
  }, [removed, reduce]);

  const label = `${total.toLocaleString("en-US")} AqSolDB rows. ${highlighted.toLocaleString("en-US")} of them are the same molecules as ESOL${
    removed ? " and have been removed from the training set." : "."
  }`;

  return (
    <div className="waffle" ref={ref}>
      <canvas ref={canvas} style={{ width: w, height: h }} role="img" aria-label={label} />
    </div>
  );
}
