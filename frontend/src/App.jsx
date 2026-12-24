import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import PredictPage from "./pages/PredictPage";
import ResultsPage from "./pages/ResultsPage";
import AuditPage from "./pages/AuditPage";

// A new page starts at the top, unless the link names a spot on it (for example /audit#highlights).
function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
      return undefined;
    }
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(hash.slice(1));
      if (target) target.scrollIntoView({ block: "start" });
      else window.scrollTo(0, 0);
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname, hash]);
  return null;
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Navbar />
      <main>
        <Routes>
          <Route path="/" element={<PredictPage />} />
          <Route path="/results" element={<ResultsPage />} />
          <Route path="/audit" element={<AuditPage />} />
          <Route path="/predict" element={<Navigate to="/" replace />} />
          <Route path="/models" element={<Navigate to="/results" replace />} />
          <Route path="/about" element={<Navigate to="/audit" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="footer">
        <div className="page">
          <p>
            Models: Chemprop 2.3.1, 30 epochs, trained on CPU. Data: ESOL, Lipophilicity, FreeSolv and Tox21 from MoleculeNet. For research
            and teaching, not for safety or regulatory decisions.
          </p>
          <a href="https://github.com/venkatesh2801/molecule-insight">Source on GitHub</a>
        </div>
      </footer>
    </>
  );
}
