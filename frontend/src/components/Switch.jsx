import { motion } from "framer-motion";

export default function Switch({ checked, onChange, children }) {
  return (
    <label className="switch">
      <input type="checkbox" className="sr-only" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="switch-track" aria-hidden="true">
        <motion.span className="switch-thumb" animate={{ x: checked ? 16 : 0 }} transition={{ type: "spring", stiffness: 500, damping: 32 }} />
      </span>
      <span className="switch-label">{children}</span>
    </label>
  );
}
