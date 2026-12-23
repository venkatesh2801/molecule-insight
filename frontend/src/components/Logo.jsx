import { motion } from "framer-motion";

// A benzene ring with one vertex marked: the "prediction" colour on the structure.
export default function Logo({ size = 26 }) {
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      aria-hidden="true"
      whileHover={{ rotate: 60 }}
      transition={{ type: "spring", stiffness: 220, damping: 16 }}
    >
      <polygon
        points="14,2.5 24,8.25 24,19.75 14,25.5 4,19.75 4,8.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="14" cy="14" r="5.2" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="14" cy="2.5" r="3.1" fill="var(--prediction)" />
    </motion.svg>
  );
}
