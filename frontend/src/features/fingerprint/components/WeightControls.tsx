import { useActiveWeights, useWeightPresets } from "../hooks/useFingerprint";
import { DIMENSIONS, percent, rebalance, sameWeights, weightsOf } from "../lib/similarity";
import type { DimensionWeights } from "../types";

interface WeightControlsProps { weights: DimensionWeights; onChange: (weights: DimensionWeights) => void }

/** How much each kind of record counts towards the match. */
export function WeightControls({ weights, onChange }: WeightControlsProps) {
  const { data: presets } = useWeightPresets();
  const { data: active } = useActiveWeights();
  const matching = presets?.find((p) => sameWeights(weightsOf(p), weights));
  return (
    <section className="panel" aria-labelledby="weights-title">
      <div className="section-head">
        <h2 className="section-title" id="weights-title">Weights</h2>
        <span className="section-note">{matching ? matching.name : "Custom"}{active && ` (workspace default: ${active.name})`}</span>
      </div>
      {presets && presets.length > 0 && (
        <div className="toolbar" role="group" aria-label="Weight presets" style={{ marginBottom: 10 }}>
          {presets.map((p) => <button key={p.id} type="button" className="filter-chip" aria-pressed={matching?.id === p.id} onClick={() => onChange(weightsOf(p))}>{p.name}</button>)}
        </div>
      )}
      {DIMENSIONS.map(({ key, label }) => (
        <label key={key} className={`dimension weight-control dimension-${key}`}>
          <span>{label}</span>
          <input type="range" min={0} max={100} aria-label={`${label} similarity weight`} value={Math.round(weights[key] * 100)} onChange={(e) => onChange(rebalance(weights, key, Number(e.target.value) / 100))} />
          <span>{percent(weights[key])}</span>
        </label>
      ))}
    </section>
  );
}
