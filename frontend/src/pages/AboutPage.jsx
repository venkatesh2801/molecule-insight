import GlassCard from "../components/GlassCard";

export default function AboutPage() {
  return (
    <div className="layout-grid">
      <GlassCard>
        <h2 className="section-title">About This Project</h2>
        <p className="section-text">
          Molecule Insight is a frontend layer for your molecular ML pipeline. It is aligned with
          scripts that preprocess MolecularNet datasets and run Chemprop inference on SMILES input.
        </p>
      </GlassCard>

      <div className="grid-two">
        <GlassCard>
          <h3 className="item-title">Pipeline</h3>
          <p className="item-text">Dataset download to data preprocessing to model prediction.</p>
        </GlassCard>
        <GlassCard>
          <h3 className="item-title">Targets</h3>
          <p className="item-text">Solubility, LogP, hydration energy, and toxicity endpoints.</p>
        </GlassCard>
        <GlassCard>
          <h3 className="item-title">Interpretability</h3>
          <p className="item-text">
            Descriptor panels are included to display chemically meaningful context.
          </p>
        </GlassCard>
      </div>
    </div>
  );
}
