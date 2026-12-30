import type { MeasurementType } from "../types";

export interface TemplateField { type: MeasurementType; name: string; unit: string; isTarget?: boolean }
export interface MeasurementTemplate { label: string; description: string; fields: TemplateField[] }

export const MEASUREMENT_TEMPLATES: MeasurementTemplate[] = [
  {
    label: "Solid tumor (RECIST)",
    description: "Longest diameters of target lesions",
    fields: [
      { type: "longest_diameter", name: "Target lesion 1", unit: "mm", isTarget: true },
      { type: "longest_diameter", name: "Target lesion 2", unit: "mm", isTarget: true },
      { type: "perpendicular_diameter", name: "Target lesion 1, perpendicular", unit: "mm" },
    ],
  },
  {
    label: "COVID lung CT",
    description: "Severity and extent of pneumonia",
    fields: [
      { type: "ct_severity_score", name: "CT severity index (0 to 25)", unit: "score" },
      { type: "ground_glass_extent", name: "Ground glass opacity", unit: "%" },
      { type: "consolidation_extent", name: "Consolidation", unit: "%" },
      { type: "opacity_score", name: "Total opacity score", unit: "%" },
    ],
  },
  {
    label: "PET response (Lugano)",
    description: "Uptake and metabolic volume",
    fields: [
      { type: "suvmax", name: "SUVmax", unit: "SUV" },
      { type: "metabolic_tumor_volume", name: "Metabolic tumor volume", unit: "cm3" },
      { type: "total_lesion_glycolysis", name: "Total lesion glycolysis", unit: "g" },
    ],
  },
  {
    label: "Tumor volume",
    description: "Volume, diameter and density",
    fields: [
      { type: "tumor_volume", name: "Tumor volume", unit: "cm3" },
      { type: "longest_diameter", name: "Longest diameter", unit: "mm" },
      { type: "density_hu", name: "Mean density", unit: "HU" },
      { type: "lesion_count", name: "Lesion count", unit: "count" },
    ],
  },
];
