import type { ImagingCohortCriterion, ImagingCriteriaType } from "../types";

export const CRITERION_TYPE_NAMES: Record<ImagingCriteriaType, string> = {
  modality: "Modality", anatomy: "Body part", quantitative: "Measured feature", ai_classification: "AI classification", dose: "Radiation dose",
};

/** The builder stores its own wording as `label`; older definitions are shown as written. */
export function describeCriterion(criterion: ImagingCohortCriterion): string {
  const definition = criterion.criteria_definition;
  if (typeof definition.label === "string") return definition.label;
  return Object.entries(definition).map(([key, value]) => `${key}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`).join(", ");
}
