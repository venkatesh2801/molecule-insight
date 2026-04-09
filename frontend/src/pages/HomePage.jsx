import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import GlassCard from "../components/GlassCard";

const highlights = [
  "Predict solubility, lipophilicity, hydration energy, and toxicity",
  "Built around Chemprop model outputs from your Python pipeline",
  "Clean flow from SMILES input to interpretable molecular insights"
];

export default function HomePage() {
  return (
    <div className="layout-grid">
      <GlassCard className="hero-card">
        <h1 className="hero-title">Predict molecular behavior with clarity.</h1>
        <p className="hero-text">
          This interface is designed for your ESOL/LogP/FreeSolv/Tox21 workflow, with smooth
          interactions and focused data presentation.
        </p>
        <div className="hero-actions">
          <Link to="/predict" className="btn btn-primary">
            Start Prediction
            <ArrowRight size={16} />
          </Link>
          <Link to="/models" className="btn btn-secondary">
            View Models
          </Link>
        </div>
      </GlassCard>

      <div className="grid-two">
        {highlights.map((item) => (
          <GlassCard key={item}>
            <p className="card-text">{item}</p>
          </GlassCard>
        ))}
      </div>
    </div>
  );
}
