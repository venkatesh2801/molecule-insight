import { motion } from "framer-motion";
import { NavLink } from "react-router-dom";
import Logo from "./Logo";
import StatusDot from "./StatusDot";

const items = [
  { to: "/", label: "Predict", end: true },
  { to: "/results", label: "Results" },
  { to: "/audit", label: "Audit" }
];

export default function Navbar() {
  return (
    <header className="nav">
      <div className="nav-inner">
        <NavLink to="/" className="wordmark" aria-label="Molecule Insight, home">
          <Logo />
          <span>Molecule Insight</span>
        </NavLink>

        <nav className="nav-links" aria-label="Main">
          {items.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className="nav-link">
              {({ isActive }) => (
                <>
                  <span>{item.label}</span>
                  {isActive && <motion.span layoutId="nav-underline" className="nav-underline" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <StatusDot />
      </div>
    </header>
  );
}
