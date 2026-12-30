import type { ClinicianRating, DimensionWeights, FusionWeightConfig, SearchContext } from "../types";

export type Dimension = keyof DimensionWeights;

export const DIMENSIONS: { key: Dimension; label: string; source: string }[] = [
  { key: "genomic", label: "Genomic", source: "variants and actionability" },
  { key: "volumetric", label: "Volumetric", source: "imaging measurements" },
  { key: "clinical", label: "Clinical", source: "conditions, drugs and labs" },
];

export const RATINGS: { value: ClinicianRating; label: string }[] = [
  { value: "excellent", label: "Excellent" },
  { value: "good", label: "Good" },
  { value: "mixed", label: "Mixed" },
  { value: "poor", label: "Poor" },
  { value: "failure", label: "Failure" },
];

export const CONTEXT_LABELS: Record<SearchContext, string> = {
  point_of_care: "Point of care", tumor_board: "Tumor board", research: "Research",
};

export const EQUAL_WEIGHTS: DimensionWeights = { genomic: 0.34, volumetric: 0.33, clinical: 0.33 };

export function weightsOf(config: FusionWeightConfig): DimensionWeights {
  return { genomic: config.genomic_weight, volumetric: config.volumetric_weight, clinical: config.clinical_weight };
}

export function sameWeights(a: DimensionWeights, b: DimensionWeights): boolean {
  return DIMENSIONS.every(({ key }) => Math.abs(a[key] - b[key]) < 0.001);
}

const cents = (value: number) => Math.round(value * 100) / 100;

/** Sets one weight and shares the rest between the others in proportion, so the total stays 1. */
export function rebalance(weights: DimensionWeights, changed: Dimension, value: number): DimensionWeights {
  const next = Math.min(1, Math.max(0, value));
  const [first, second] = DIMENSIONS.map((d) => d.key).filter((key) => key !== changed);
  const others = weights[first] + weights[second];
  const share = cents((1 - next) * (others === 0 ? 0.5 : weights[first] / others));
  return { ...weights, [changed]: next, [first]: share, [second]: cents(1 - next - share) };
}

export function percent(score: number | null | undefined): string | null {
  return typeof score === "number" && Number.isFinite(score) ? `${Math.round(Math.min(1, Math.max(0, score)) * 100)}%` : null;
}

/** "dose-reduction" reads as "Dose reduction"; gene and drug names keep their own capitals. */
export function tagLabel(tag: string): string {
  if (/[A-Z]/.test(tag)) return tag;
  const text = tag.replace(/-/g, " ").replace(/\bae$/, "adverse event");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
