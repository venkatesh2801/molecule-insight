import { useId, useRef } from "react";
import { motion } from "framer-motion";

// A row of choices with an underline that slides to the selected one. Arrow keys move between them.
export default function Segmented({ label, options, value, onChange }) {
  const id = useId();
  const refs = useRef({});

  const onKeyDown = (event, index) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = options[(index + step + options.length) % options.length];
    onChange(next.key);
    refs.current[next.key]?.focus();
  };

  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option, index) => {
        const active = option.key === value;
        return (
          <button
            key={option.key}
            ref={(node) => (refs.current[option.key] = node)}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            className={`segment ${active ? "is-active" : ""}`}
            onClick={() => onChange(option.key)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span className="segment-label">{option.label}</span>
            {option.hint && <span className="segment-hint">{option.hint}</span>}
            {active && <motion.span layoutId={`segment-${id}`} className="segment-bar" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
          </button>
        );
      })}
    </div>
  );
}
