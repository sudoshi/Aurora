import type { CriteriaType } from "../types";

export const CRITERIA_TYPES: { value: CriteriaType; label: string; hint: string }[] = [
  { value: "gene_mutation", label: "Gene variant", hint: "EGFR p.Leu858Arg, or any KRAS variant" },
  { value: "tmb", label: "Tumor mutational burden", hint: "10 mutations per megabase or more" },
  { value: "msi", label: "Microsatellite instability", hint: "MSI-high, MSI-low or stable" },
  { value: "fusion", label: "Gene fusion", hint: "ALK rearrangement, BCR::ABL1" },
  { value: "pathogenicity", label: "Pathogenicity", hint: "By recorded classification" },
  { value: "treatment_episode", label: "Treatment regimen", hint: "Osimertinib, FOLFOX" },
];

export const TMB_OPERATORS = { gte: "≥", gt: ">", lte: "≤", lt: "<" } as const;
export type TmbOperator = keyof typeof TMB_OPERATORS;
export const MSI_STATUSES: Record<string, string> = { "MSI-H": "MSI-high", any_unstable: "MSI-high or MSI-low", "MSI-L": "MSI-low", MSS: "Microsatellite stable" };
export const PATHOGENICITY_CLASSES = ["Pathogenic", "Likely pathogenic", "Uncertain significance"];

/** Every field the form can hold. Only those of the chosen type are saved. */
export interface CriterionForm {
  type: CriteriaType;
  gene: string;
  hgvs: string;
  tmbOperator: TmbOperator;
  tmbValue: string;
  msiStatus: string;
  gene1: string;
  gene2: string;
  classes: string[];
  regimen: string;
  exclude: boolean;
}

export const EMPTY_FORM: CriterionForm = {
  type: "gene_mutation", gene: "", hgvs: "", tmbOperator: "gte", tmbValue: "10", msiStatus: "MSI-H",
  gene1: "", gene2: "", classes: ["Pathogenic", "Likely pathogenic"], regimen: "", exclude: false,
};

export function toDefinition(f: CriterionForm): Record<string, unknown> {
  const fields: Record<CriteriaType, Record<string, unknown>> = {
    gene_mutation: { gene: f.gene.trim(), ...(f.hgvs.trim() ? { hgvs: f.hgvs.trim() } : {}) },
    tmb: { tmbOperator: f.tmbOperator, tmbValue: Number(f.tmbValue), tmbUnit: "mut/Mb" },
    msi: { msiStatus: f.msiStatus },
    fusion: { gene1: f.gene1.trim(), ...(f.gene2.trim() ? { gene2: f.gene2.trim() } : {}) },
    pathogenicity: { clinvarClasses: f.classes },
    treatment_episode: { regimenName: f.regimen.trim() },
  };
  return { ...fields[f.type], exclude: f.exclude };
}

export function fromDefinition(type: CriteriaType, d: Record<string, unknown>): CriterionForm {
  const text = (key: string, fallback = "") => (typeof d[key] === "string" || typeof d[key] === "number" ? String(d[key]) : fallback);
  const operator = text("tmbOperator");
  return {
    type,
    gene: text("gene"), hgvs: text("hgvs"),
    tmbOperator: operator in TMB_OPERATORS ? (operator as TmbOperator) : "gte", tmbValue: text("tmbValue", "10"),
    msiStatus: text("msiStatus", "MSI-H"), gene1: text("gene1"), gene2: text("gene2"),
    classes: Array.isArray(d.clinvarClasses) ? d.clinvarClasses.map(String) : [],
    regimen: text("regimenName"), exclude: d.exclude === true,
  };
}

export function isComplete(f: CriterionForm): boolean {
  switch (f.type) {
    case "gene_mutation": return f.gene.trim() !== "";
    case "tmb": return Number(f.tmbValue) > 0;
    case "msi": return true;
    case "fusion": return f.gene1.trim() !== "";
    case "pathogenicity": return f.classes.length > 0;
    case "treatment_episode": return f.regimen.trim() !== "";
  }
}

export function describeCriterion(f: CriterionForm): string {
  const text = {
    gene_mutation: f.hgvs ? `${f.gene} ${f.hgvs}` : `any ${f.gene} variant`,
    tmb: `tumor mutational burden ${TMB_OPERATORS[f.tmbOperator]} ${f.tmbValue} mut/Mb`,
    msi: MSI_STATUSES[f.msiStatus] ?? f.msiStatus,
    fusion: f.gene2 ? `${f.gene1}::${f.gene2} fusion` : `${f.gene1} rearrangement`,
    pathogenicity: `a variant recorded as ${f.classes.join(" or ")}`,
    treatment_episode: `treatment with ${f.regimen}`,
  }[f.type];
  return `${f.exclude ? "Leaves out" : "Includes"} patients with ${text}`;
}
