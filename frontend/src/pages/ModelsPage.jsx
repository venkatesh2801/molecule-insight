import GlassCard from "../components/GlassCard";

const models = [
  {
    name: "ESOL",
    type: "Regression",
    output: "Aqueous solubility"
  },
  {
    name: "Lipophilicity",
    type: "Regression",
    output: "LogP"
  },
  {
    name: "FreeSolv",
    type: "Regression",
    output: "Hydration energy"
  },
  {
    name: "Tox21",
    type: "Multi-label classification",
    output: "Toxicity probabilities"
  }
];

export default function ModelsPage() {
  return (
    <div className="layout-grid">
      <GlassCard>
        <h2 className="section-title">Available Models</h2>
        <p className="section-text">
          Each model focuses on a different molecular property used in your prediction workflow.
        </p>
      </GlassCard>

      <div className="grid-two">
        {models.map((model) => (
          <GlassCard key={model.name}>
            <h3 className="item-title">{model.name}</h3>
            <p className="item-text">
              <strong>Type:</strong> {model.type}
            </p>
            <p className="item-text">
              <strong>Output:</strong> {model.output}
            </p>
          </GlassCard>
        ))}
      </div>
    </div>
  );
}
