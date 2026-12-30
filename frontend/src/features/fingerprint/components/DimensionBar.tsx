import type { Dimension } from "../lib/similarity";
import { percent } from "../lib/similarity";

interface DimensionBarProps { dimension: Dimension; label: string; value: number | null }

export function DimensionBar({ dimension, label, value }: DimensionBarProps) {
  const text = percent(value);
  return (
    <div className={`dimension dimension-${dimension}${text ? "" : " is-missing"}`} title={text ? `${label} similarity ${text}` : `${label}: not available for both patients`}>
      <span>{label}</span>
      <span className="dimension-track">{text && <span style={{ width: text }} />}</span>
      <span>{text ?? "No data"}</span>
    </div>
  );
}
