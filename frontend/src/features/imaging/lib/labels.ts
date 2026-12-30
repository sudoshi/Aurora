import { formatDate, humanize } from "@/lib/dates";

/** Records name one modality in several ways ("MR" and "MRI"), so views group by these names. */
const MODALITY_NAMES: Record<string, string> = {
  CT: "CT", MR: "MRI", MRI: "MRI", PT: "PET", PET: "PET", US: "Ultrasound",
  XR: "X-ray", CR: "X-ray", DX: "X-ray", MG: "Mammography", NM: "Nuclear medicine",
  XA: "Angiography", RF: "Fluoroscopy", EMG: "EMG", OP: "Eye photography",
};

export function modalityName(code: string | null | undefined): string {
  if (!code) return "Unknown";
  return MODALITY_NAMES[code.toUpperCase()] ?? code;
}

/** Filter options keep the stored code, because the server matches it exactly. */
export function modalityOptions(counts: Record<string, number>): { value: string; label: string }[] {
  const codes = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
  return codes.map((code) => {
    const name = modalityName(code);
    const shared = codes.filter((other) => modalityName(other) === name).length > 1;
    return { value: code, label: `${name}${shared ? `, recorded as ${code}` : ""} (${counts[code]})` };
  });
}

/** "chest_abdomen" and "Chest/Abdomen" → "Chest/abdomen". */
export function bodyPartName(value: string | null | undefined): string {
  if (!value) return "";
  return humanize(value.toLowerCase().replace(/_/g, "/").replace(/\s*\/\s*/g, "/")).replace("Whole/body", "Whole body").replace("Lymph/node", "Lymph node");
}

const MEASUREMENT_NAMES: Record<string, string> = {
  suvmax: "SUVmax", density_hu: "Density", ct_severity_score: "CT severity score", recist: "Target lesion",
  volumetric: "Volumetric measurement",
};

export function measurementTypeName(type: string): string {
  return MEASUREMENT_NAMES[type.toLowerCase()] ?? (type.includes("_") || type === type.toLowerCase() ? humanize(type) : type);
}

export const RESPONSE_NAMES: Record<string, string> = {
  CR: "Complete response", PR: "Partial response", SD: "Stable disease", PD: "Progressive disease", NE: "Not evaluable",
};

export const CRITERIA_NAMES: Record<string, string> = {
  recist: "RECIST 1.1", ct_severity: "CT severity", deauville: "Deauville/Lugano", rano: "RANO",
};

export const FEATURE_TYPE_NAMES: Record<string, string> = {
  nlp_finding: "Text finding", ai_classification: "AI classification", radiomic: "Radiomic", manual: "Entered by hand",
};

export function studyTitle(study: { study_description?: string | null; description?: string | null; modality: string | null }): string {
  return study.study_description || study.description || `${modalityName(study.modality)} study`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

/** Up to two decimals, without trailing zeros. */
export function formatValue(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function signedPercent(value: number): string {
  return `${value > 0 ? "+" : ""}${value.toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
}

/** "Jun 2025" for an axis position. */
export function monthName(time: number): string {
  const date = new Date(time);
  return formatDate(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`, { month: "short", year: "numeric" });
}
